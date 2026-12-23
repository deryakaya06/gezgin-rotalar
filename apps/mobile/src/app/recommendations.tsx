import { PlacePhoto } from '@/components/place-photo';
import { useMemo, useState, type ComponentProps } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  RECOMMENDATION_STRATEGIES,
  personalizeWeights,
  recommendLocations,
  type SignalWeights,
} from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/ui/back-button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { FadeInItem } from '@/components/ui/motion';
import { ContentColumn, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useDismissedPlaces } from '@/hooks/use-dismissed-places';
import { useRecommender } from '@/hooks/use-recommender';
import { useTheme } from '@/hooks/use-theme';

const LIST_SIZE = 15;

/** Kullanıcının seçebildiği öneri biçimleri. */
type Mode = 'zevk' | 'benzer' | 'populer';

/**
 * Zevkime Göre ve Benzer Gezginler'de seçeneğin ağırlıkları, cihazda lojistik regresyonla
 * öğrenilen (ve "Bunu önerme" seçimleriyle kişiselleştirilen) ağırlıklarla bu oranda karışır.
 * Model kullanıcıya gösterilmez; yalnızca sıralamayı ona göre inceltir.
 */
const LEARNED_SHARE = 0.5;

function blend(base: SignalWeights, learned: SignalWeights): SignalWeights {
  const mix = (k: keyof SignalWeights) => (1 - LEARNED_SHARE) * base[k] + LEARNED_SHARE * learned[k];
  return {
    collaborative: mix('collaborative'),
    content: mix('content'),
    popularity: mix('popularity'),
    quality: mix('quality'),
  };
}

const MODES: {
  key: Mode;
  title: string;
  description: string;
  icon: ComponentProps<typeof Ionicons>['name'];
}[] = [
  {
    key: 'zevk',
    title: 'Zevkime Göre',
    description: 'Sevdiğin türde ve semtlerdeki yerler',
    icon: 'heart-outline',
  },
  {
    key: 'benzer',
    title: 'Benzer Gezginler',
    description: 'Senin gibi gezenlerin gittiği yerler',
    icon: 'people-outline',
  },
  {
    key: 'populer',
    title: 'Popüler',
    description: 'Bu ara en çok gidilen yerler',
    icon: 'flame-outline',
  },
];

/** /recommendations — kullanıcının zevkine ya da benzer gezginlere göre mekan önerileri. */
export default function RecommendationsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { user } = useAuth();
  const { data, error } = useRecommender();
  const [mode, setMode] = useState<Mode>('zevk');
  const { dismissedIds, dismiss, clear } = useDismissedPlaces();
  const [includeVisited, setIncludeVisited] = useState(false);
  const [freeOnly, setFreeOnly] = useState(false);

  // Genel model (bütün gezginler) + bu kullanıcının "Bunu önerme" seçimleriyle ince ayar.
  const learnedWeights = useMemo(() => {
    if (!data || !user || !data.learned.weights) return null;
    return personalizeWeights(data.model, user.uid, data.learned.model, dismissedIds).weights;
  }, [data, user, dismissedIds]);

  const weights = useMemo(() => {
    const base = RECOMMENDATION_STRATEGIES[mode].weights;
    return mode === 'populer' || !learnedWeights ? base : blend(base, learnedWeights);
  }, [mode, learnedWeights]);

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

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <View style={styles.header}>
            <ThemedText type="subtitle">Sana Özel Öneriler</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {data
                ? myVisits > 0
                  ? `Gittiğin ${myVisits} yere bakarak seçtik. Check-in yaptıkça öneriler sana daha çok benzeyecek.`
                  : 'Henüz check-in yapmadın; şimdilik en sevilen yerleri gösteriyoruz. Gezdikçe öneriler sana göre şekillenir.'
                : error
                  ? `Öneriler yüklenemedi: ${error}`
                  : 'Öneriler hazırlanıyor...'}
            </ThemedText>
          </View>

          <View style={styles.modes}>
            {MODES.map((m) => {
              const selected = mode === m.key;
              return (
                <Pressable
                  key={m.key}
                  onPress={() => setMode(m.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.mode,
                    {
                      backgroundColor: selected ? theme.primarySoft : theme.backgroundElement,
                      borderColor: selected ? theme.primary : 'transparent',
                    },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name={m.icon} size={20} color={selected ? theme.primary : theme.textSecondary} />
                  <ThemedText type="smallBold" style={selected && { color: theme.primary }}>
                    {m.title}
                  </ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary">
                    {m.description}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.chips}>
            <Chip
              label="Gittiğim yerler de"
              selected={includeVisited}
              onPress={() => setIncludeVisited((v) => !v)}
            />
            <Chip label="Yalnızca ücretsiz" selected={freeOnly} onPress={() => setFreeOnly((v) => !v)} />
          </View>

          <Pressable
            onPress={() => router.push('/surprise')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.surprise, { backgroundColor: theme.highlightSoft }, pressed && styles.pressed]}
          >
            <Ionicons name="sparkles" size={18} color={theme.highlight} />
            <ThemedText type="smallBold" style={styles.main}>
              Bu önerilerden bugün için bir Sürpriz Rota kur
            </ThemedText>
            <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
          </Pressable>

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
                      <PlacePhoto name={location.name} url={location.coverPhotoUrl} />
                      <View style={styles.main}>
                        <ThemedText type="defaultSemiBold">{location.name}</ThemedText>
                        <ThemedText type="caption" themeColor="textSecondary">
                          {[location.category, location.district, location.isFree ? 'Ücretsiz' : null]
                            .filter(Boolean)
                            .join(' · ')}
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
                      <View key={reason} style={styles.reason}>
                        <Ionicons name="checkmark-circle" size={14} color={theme.primary} />
                        <ThemedText type="small" themeColor="textSecondary" style={styles.main}>
                          {reason}
                        </ThemedText>
                      </View>
                    ))}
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

          {dismissedIds.size > 0 ? (
            <Pressable onPress={clear} hitSlop={8} accessibilityRole="button" style={styles.centeredSelf}>
              <ThemedText type="small" style={{ color: theme.primary }}>
                Gizlediğin {dismissedIds.size} yeri geri getir
              </ThemedText>
            </Pressable>
          ) : data && recommendations.length > 0 ? (
            <ThemedText type="caption" themeColor="textSecondary" style={styles.centered}>
              İlgini çekmeyen yerleri ✕ ile gizleyebilirsin.
            </ThemedText>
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
  header: { gap: Spacing.one },
  modes: { flexDirection: 'row', gap: Spacing.two },
  mode: {
    flex: 1,
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: 1.5,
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
  reason: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  main: { flex: 1 },
  pressed: { opacity: 0.8 },
  centered: { textAlign: 'center' },
  centeredSelf: { alignSelf: 'center' },
});
