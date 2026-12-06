import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  RECOMMENDATION_STRATEGIES,
  evaluateHitRate,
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
import { useRecommender } from '@/hooks/use-recommender';
import { useTheme } from '@/hooks/use-theme';

const LIST_SIZE = 15;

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
      <View style={[styles.track, { backgroundColor: theme.backgroundElement, opacity: weight > 0 ? 1 : 0.4 }]}>
        <View style={[styles.fill, { width: `${Math.round(value * 100)}%`, backgroundColor: theme.primary }]} />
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
  const [strategy, setStrategy] = useState<RecommendationStrategy>('karma');
  const [includeVisited, setIncludeVisited] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [evaluation, setEvaluation] = useState<{ users: number; hits: number; hitRate: number } | null>(null);

  const weights = RECOMMENDATION_STRATEGIES[strategy].weights;
  const recommendations = useMemo(() => {
    if (!data || !user) return [];
    return recommendLocations(data.model, user.uid, {
      weights,
      includeVisited,
      limit: data.locations.length,
    })
      .filter((r) => !freeOnly || data.locationsById.get(r.id)?.isFree)
      .slice(0, LIST_SIZE);
  }, [data, user, weights, includeVisited, freeOnly]);

  const myVisits = user ? (data?.model.matrix.get(user.uid)?.size ?? 0) : 0;

  function evaluate() {
    if (!data) return;
    setEvaluation(evaluateHitRate(data.interactions, data.locations, { k: 5, weights }));
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <ThemedText type="subtitle">Sana Özel Öneriler</ThemedText>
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
            {(Object.keys(RECOMMENDATION_STRATEGIES) as RecommendationStrategy[]).map((key) => (
              <Chip
                key={key}
                label={RECOMMENDATION_STRATEGIES[key].label}
                selected={strategy === key}
                onPress={() => {
                  setStrategy(key);
                  setEvaluation(null);
                }}
              />
            ))}
          </View>
          <ThemedText type="caption" themeColor="textSecondary">
            {RECOMMENDATION_STRATEGIES[strategy].description}
          </ThemedText>
          <View style={styles.chips}>
            <Chip label="Gittiğim yerler de" selected={includeVisited} onPress={() => setIncludeVisited((v) => !v)} />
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
                    </View>
                    {rec.reasons.map((reason) => (
                      <ThemedText key={reason} type="small" themeColor="textSecondary">
                        • {reason}
                      </ThemedText>
                    ))}
                    {showDetails
                      ? (Object.keys(SIGNAL_LABELS) as (keyof SignalWeights)[]).map((key) => (
                          <SignalBar key={key} label={SIGNAL_LABELS[key]} value={rec.parts[key]} weight={weights[key]} />
                        ))
                      : null}
                  </Card>
                </Pressable>
              </FadeInItem>
            );
          })}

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
              <Button title="Modeli Değerlendir (isabet@5)" variant="outline" size="small" onPress={evaluate} />
              {evaluation ? (
                <ThemedText type="small">
                  {evaluation.users === 0
                    ? 'Değerlendirme için en az iki farklı mekana gitmiş kullanıcı yok.'
                    : `Birini dışarıda bırak testi: ${evaluation.users} kullanıcının son gittiği mekan saklandı; ` +
                      `${evaluation.hits} tanesi ilk 5 öneride çıktı (isabet oranı %${Math.round(evaluation.hitRate * 100)}).`}
                </ThemedText>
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
});
