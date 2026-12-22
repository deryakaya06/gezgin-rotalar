import { PlacePhoto } from '@/components/place-photo';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  RECOMMENDATION_STRATEGIES,
  evaluateHitRate,
  learnSignalWeights,
  personalizeWeights,
  recommendLocations,
  type RecommendationStrategy,
  type SignalWeights,
} from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { FadeInItem } from '@/components/ui/motion';
import { ContentColumn, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useDismissedPlaces } from '@/hooks/use-dismissed-places';
import { useRecommender } from '@/hooks/use-recommender';
import { useTheme } from '@/hooks/use-theme';

const LIST_SIZE = 15;

/** Elle ayarlanmış stratejiler ve veriden öğrenilen ağırlıklar. */
type Choice = RecommendationStrategy | 'ogrenilmis';
const LEARNED_LABEL = 'Öğrenilmiş (ML)';

const SIGNAL_LABELS: Record<keyof SignalWeights, string> = {
  collaborative: 'Benzer gezginler',
  content: 'Zevkine uyum',
  popularity: 'Popülerlik',
  quality: 'Mekan puanı',
};

/** Bir sinyalin 0–1 arası değerini yatay çubukla gösterir. */
function SignalBar({ label, value, weight }: { label: string; value: number; weight: number }) {
  const theme = useTheme();
  return (
    <View style={styles.signal} accessibilityLabel={`${label}: yüzde ${Math.round(value * 100)}`}>
      <ThemedText type="caption" themeColor="textSecondary" style={styles.signalLabel}>
        {label}
      </ThemedText>
      <View
        style={[styles.track, { backgroundColor: theme.backgroundElement, opacity: weight > 0 ? 1 : 0.4 }]}
      >
        <View
          style={[styles.fill, { width: `${Math.round(value * 100)}%`, backgroundColor: theme.primary }]}
        />
      </View>
      <ThemedText type="caption" themeColor="textSecondary" style={styles.signalValue}>
        {Math.round(value * 100)}
      </ThemedText>
    </View>
  );
}

/** /recommendations — cihazda eğitilen öneri modelinin tüm önerileri ve seçenekleri. */
export default function RecommendationsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { user } = useAuth();
  const { data, error, reload } = useRecommender();
  const [strategy, setStrategy] = useState<Choice>('ogrenilmis');
  const { dismissedIds, dismiss, clear } = useDismissedPlaces();
  const [includeVisited, setIncludeVisited] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [evaluation, setEvaluation] = useState<
    { label: string; hitRate: number; users: number; hits: number }[] | null
  >(null);

  // Genel model (bütün kullanıcılar) + bu kullanıcının "Bunu önerme" seçimleriyle ince ayar.
  const personal = useMemo(() => {
    if (!data || !user) return null;
    return personalizeWeights(data.model, user.uid, data.learned.model, dismissedIds);
  }, [data, user, dismissedIds]);
  const learnedWeights = personal?.weights ?? RECOMMENDATION_STRATEGIES.karma.weights;

  const weights = strategy === 'ogrenilmis' ? learnedWeights : RECOMMENDATION_STRATEGIES[strategy].weights;
  const recommendations = useMemo(() => {
    if (!data || !user) return [];
    return recommendLocations(data.model, user.uid, {
      weights,
      includeVisited,
      limit: data.locations.length,
    })
      .filter((r) => !dismissedIds.has(r.id) && (!freeOnly || data.locationsById.get(r.id)?.isFree))
      .slice(0, LIST_SIZE);
  }, [data, user, weights, includeVisited, freeOnly, dismissedIds]);

  const myVisits = user ? (data?.model.matrix.get(user.uid)?.size ?? 0) : 0;

  /**
   * Bütün stratejileri aynı testte karşılaştırır. Adil olsun diye öğrenilen ağırlıklar,
   * test için saklanan son ziyaretler hiç görülmeden yeniden öğrenilir.
   */
  function evaluate() {
    if (!data) return;
    const fair = learnSignalWeights(data.interactions, data.locations, { excludeLatest: true }).weights;
    const rows = [
      { label: LEARNED_LABEL, weights: fair ?? RECOMMENDATION_STRATEGIES.karma.weights },
      ...(Object.keys(RECOMMENDATION_STRATEGIES) as RecommendationStrategy[]).map((key) => ({
        label: RECOMMENDATION_STRATEGIES[key].label,
        weights: RECOMMENDATION_STRATEGIES[key].weights,
      })),
    ];
    setEvaluation(
      rows
        .map((row) => ({
          label: row.label,
          ...evaluateHitRate(data.interactions, data.locations, { k: 5, weights: row.weights }),
        }))
        .sort((a, b) => b.hitRate - a.hitRate),
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <ThemedText type="subtitle">Sana Özel Öneriler</ThemedText>
          <Pressable
            onPress={() => router.push('/surprise')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.surprise, { backgroundColor: theme.highlightSoft }, pressed && styles.pressed]}
          >
            <Ionicons name="sparkles" size={18} color={theme.highlight} />
            <ThemedText type="smallBold" style={{ flex: 1 }}>
              Bu önerilerden bugün için bir Sürpriz Rota kur
            </ThemedText>
            <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
          </Pressable>
          <ThemedText type="small" themeColor="textSecondary">
            {data
              ? `Öneri modeli cihazında son ${data.interactions.length} check-in ile eğitildi. ` +
                (myVisits > 0
                  ? `Senin ${myVisits} farklı mekan ziyaretin hesaba katıldı.`
                  : 'Henüz check-in yapmadığın için popüler ve yüksek puanlı yerler öneriliyor.')
              : error
                ? `Öneriler yüklenemedi: ${error}`
                : 'Model eğitiliyor...'}
          </ThemedText>

          <View style={styles.chips}>
            <Chip
              label={LEARNED_LABEL}
              selected={strategy === 'ogrenilmis'}
              onPress={() => setStrategy('ogrenilmis')}
            />
            {(Object.keys(RECOMMENDATION_STRATEGIES) as RecommendationStrategy[]).map((key) => (
              <Chip
                key={key}
                label={RECOMMENDATION_STRATEGIES[key].label}
                selected={strategy === key}
                onPress={() => setStrategy(key)}
              />
            ))}
          </View>
          {strategy === 'ogrenilmis' ? (
            <Card style={styles.learned}>
              <ThemedText type="smallBold">Modelin öğrendiği ağırlıklar</ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                Lojistik regresyon, gezginlerin gerçekten gittiği yerleri (pozitif) gitmedikleriyle (negatif)
                karşılaştırarak hangi sinyalin önemli olduğunu öğrendi
                {data
                  ? ` (${data.learned.model.examples} örnek, kayıp ${data.learned.model.loss.toFixed(2)})`
                  : ''}
                .
                {personal && personal.model.examples > 0
                  ? ` "Bunu önerme" seçimlerinle sana göre ince ayar yapıldı.`
                  : ''}
              </ThemedText>
              {(Object.keys(SIGNAL_LABELS) as (keyof SignalWeights)[]).map((key) => (
                <SignalBar key={key} label={SIGNAL_LABELS[key]} value={learnedWeights[key]} weight={1} />
              ))}
              {!data?.learned.weights ? (
                <ThemedText type="caption" themeColor="textSecondary">
                  Öğrenmek için yeterli veri yok; şimdilik Karma ağırlıkları kullanılıyor.
                </ThemedText>
              ) : null}
            </Card>
          ) : (
            <ThemedText type="caption" themeColor="textSecondary">
              {RECOMMENDATION_STRATEGIES[strategy].description}
            </ThemedText>
          )}
          <View style={styles.chips}>
            <Chip
              label="Gittiğim yerler de"
              selected={includeVisited}
              onPress={() => setIncludeVisited((v) => !v)}
            />
            <Chip label="Yalnızca ücretsiz" selected={freeOnly} onPress={() => setFreeOnly((v) => !v)} />
            <Chip label="Puan dökümü" selected={showDetails} onPress={() => setShowDetails((v) => !v)} />
          </View>

          {recommendations.map((rec, index) => {
            const location = data!.locationsById.get(rec.id)!;
            return (
              <FadeInItem key={rec.id} index={index}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/location/[id]', params: { id: rec.id } })}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <Card style={styles.card}>
                    <View style={styles.cardHead}>
                      <ThemedText type="smallBold" style={{ color: theme.primary }}>
                        {index + 1}
                      </ThemedText>
                      <PlacePhoto name={location.name} url={location.coverPhotoUrl} />
                      <View style={styles.cardTitle}>
                        <ThemedText type="defaultSemiBold">{location.name}</ThemedText>
                        <ThemedText type="caption" themeColor="textSecondary">
                          {[location.category, location.district, location.isFree ? 'Ücretsiz' : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </ThemedText>
                      </View>
                      <View style={[styles.score, { backgroundColor: theme.primarySoft }]}>
                        <ThemedText type="smallBold" style={{ color: theme.primary }}>
                          %{Math.round(rec.score * 100)}
                        </ThemedText>
                      </View>
                      <Pressable
                        onPress={() => dismiss(rec.id)}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel={`${location.name}: bunu önerme`}
                      >
                        <Ionicons name="close" size={18} color={theme.textSecondary} />
                      </Pressable>
                    </View>
                    {rec.reasons.map((reason) => (
                      <ThemedText key={reason} type="small" themeColor="textSecondary">
                        • {reason}
                      </ThemedText>
                    ))}
                    {showDetails
                      ? (Object.keys(SIGNAL_LABELS) as (keyof SignalWeights)[]).map((key) => (
                          <SignalBar
                            key={key}
                            label={SIGNAL_LABELS[key]}
                            value={rec.parts[key]}
                            weight={weights[key]}
                          />
                        ))
                      : null}
                  </Card>
                </Pressable>
              </FadeInItem>
            );
          })}

          {dismissedIds.size > 0 ? (
            <Pressable onPress={clear} hitSlop={8} accessibilityRole="button" style={styles.centeredSelf}>
              <ThemedText type="small" themeColor="textSecondary">
                {dismissedIds.size} gizlenen mekanı geri getir
              </ThemedText>
            </Pressable>
          ) : (
            <ThemedText type="caption" themeColor="textSecondary" style={styles.centered}>
              İlgilenmediğin önerileri ✕ ile gizle; model bundan da öğrenir.
            </ThemedText>
          )}

          {data && recommendations.length === 0 ? (
            <ThemedText themeColor="textSecondary" style={styles.centered}>
              Bu seçeneklere uyan öneri yok.
            </ThemedText>
          ) : null}

          {data ? (
            <Card style={styles.explain}>
              <ThemedText type="defaultSemiBold">Model nasıl çalışıyor?</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                1. İşbirlikçi filtreleme: kullanıcı × mekan matrisinden mekanlar arası kosinüs benzerliği
                hesaplanır; gittiğin yerlere benzeyen mekanlar puan alır.{'\n'}
                2. İçerik tabanlı filtreleme: mekanların kategori, ilçe ve ücretsiz giriş özellikleri TF-IDF
                ile ağırlıklandırılır; ziyaretlerinden bir zevk profili çıkarılır.{'\n'}
                3. Popülerlik ve mekan puanı yeni kullanıcılar için soğuk başlangıç sorununu çözer.{'\n'}
                Eski ziyaretler 60 günlük yarı ömürle önemini yitirir. Seçtiğin strateji sinyallerin
                ağırlıklarını değiştirir.
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                4. Öğrenilmiş strateji: bu dört sinyalin ağırlıkları elle değil, lojistik regresyonla veriden
                öğrenilir.
              </ThemedText>
              <Button
                title="Stratejileri Karşılaştır (isabet@5)"
                variant="outline"
                size="small"
                onPress={evaluate}
              />
              {evaluation ? (
                evaluation[0]!.users === 0 ? (
                  <ThemedText type="small">
                    Değerlendirme için en az iki farklı mekana gitmiş kullanıcı yok.
                  </ThemedText>
                ) : (
                  <View style={styles.evaluation}>
                    <ThemedText type="caption" themeColor="textSecondary">
                      Birini dışarıda bırak testi: {evaluation[0]!.users} kullanıcının son gittiği mekan
                      saklandı; ilk 5 öneride çıkma oranı:
                    </ThemedText>
                    {evaluation.map((row) => (
                      <SignalBar key={row.label} label={row.label} value={row.hitRate} weight={1} />
                    ))}
                  </View>
                )
              ) : null}
              <Pressable onPress={reload} hitSlop={8} accessibilityRole="button">
                <ThemedText type="smallBold" style={{ color: theme.primary }}>
                  Modeli yeni verilerle yeniden eğit
                </ThemedText>
              </Pressable>
            </Card>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { ...ContentColumn, flex: 1 },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  surprise: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.medium,
  },
  card: { gap: Spacing.one },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginBottom: Spacing.one },
  cardTitle: { flex: 1 },
  score: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: Radius.pill },
  signal: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  signalLabel: { width: 112 },
  signalValue: { width: 26, textAlign: 'right' },
  track: { flex: 1, height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  explain: { gap: Spacing.two, marginTop: Spacing.two },
  pressed: { opacity: 0.8 },
  centered: { textAlign: 'center' },
  centeredSelf: { alignSelf: 'center' },
  learned: { gap: Spacing.one },
  evaluation: { gap: Spacing.one },
});
