import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  RECOMMENDATION_STRATEGIES,
  formatMinutes,
  recommendLocations,
  surpriseRoute,
  type LocationRecommendation,
} from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FadeInItem } from '@/components/ui/motion';
import { ContentColumn, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useRecommender } from '@/hooks/use-recommender';
import { useTheme } from '@/hooks/use-theme';
import { useWeather } from '@/hooks/use-weather';
import { isBadWeather, weatherIcon } from '@/services/weather';

const CITY = { city: 'İstanbul' };
const STOP_OPTIONS = [3, 4] as const;

/**
 * /surprise — Sürpriz Rota: öneri modeli senin zevkine göre mekanları puanlar; MGM'ye göre hava
 * kötüyse kapalı mekanlar seçilir; yakın ve çeşitli duraklar en kısa yürüme sırasıyla dizilir.
 * "Başka bir sürpriz" her seferinde başka bir rota kurar; beğenilen rota Gezi Planla'ya aktarılır.
 */
export default function SurpriseScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { user } = useAuth();
  const { data, error } = useRecommender();
  const weather = useWeather(CITY);
  const [seed, setSeed] = useState(() => Date.now());
  const [stops, setStops] = useState<(typeof STOP_OPTIONS)[number]>(3);

  const current = weather.report?.current ?? null;
  const badWeather = current ? isBadWeather(current.code, current.temperature) : false;

  const recommendations = useMemo(() => {
    if (!data || !user) return null;
    return recommendLocations(data.model, user.uid, {
      weights: data.learned.weights ?? RECOMMENDATION_STRATEGIES.karma.weights,
      limit: data.locations.length,
    });
  }, [data, user]);

  const route = useMemo(() => {
    if (!data || !recommendations) return null;
    return surpriseRoute(
      recommendations.map((rec) => {
        const location = data.locationsById.get(rec.id);
        return {
          id: rec.id,
          score: rec.score,
          category: location?.category,
          district: location?.district,
          coordinates: location?.coordinates,
        };
      }),
      { seed, stops, badWeather }
    );
  }, [data, recommendations, seed, stops, badWeather]);

  const reasonsById = useMemo(
    () => new Map<string, LocationRecommendation>((recommendations ?? []).map((rec) => [rec.id, rec])),
    [recommendations]
  );

  function plan() {
    if (!route) return;
    router.push({ pathname: '/plan-trip', params: { stops: route.ids.join(',') } });
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <View style={styles.titleRow}>
            <Ionicons name="sparkles" size={24} color={theme.highlight} />
            <ThemedText type="subtitle">Sürpriz Rota</ThemedText>
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            Öneri modeli gittiğin yerlerden zevkini öğrenir; havaya göre kapalı ya da açık mekanları seçer,
            birbirine yakın ve farklı türde durakları en kısa yürüme sırasına dizer.
          </ThemedText>

          {current ? (
            <View style={[styles.weather, { backgroundColor: badWeather ? theme.highlightSoft : theme.primarySoft }]}>
              <Ionicons
                name={weatherIcon(current.code)}
                size={20}
                color={badWeather ? theme.highlight : theme.primary}
              />
              <ThemedText type="small" style={styles.flex}>
                İstanbul şu an {Math.round(current.temperature)}°, {current.label.toLocaleLowerCase('tr')}.{' '}
                {badWeather ? 'Kapalı mekanlar seçildi.' : 'Gezmek için güzel bir gün.'}
              </ThemedText>
            </View>
          ) : null}

          <View style={styles.stopsRow}>
            <ThemedText type="smallBold">Durak sayısı</ThemedText>
            {STOP_OPTIONS.map((count) => (
              <Pressable
                key={count}
                onPress={() => setStops(count)}
                accessibilityRole="button"
                accessibilityState={{ selected: stops === count }}
                style={[
                  styles.stopChip,
                  { backgroundColor: stops === count ? theme.primary : theme.backgroundElement },
                ]}
              >
                <ThemedText type="smallBold" style={{ color: stops === count ? theme.onPrimary : theme.textSecondary }}>
                  {count}
                </ThemedText>
              </Pressable>
            ))}
          </View>

          {!data ? (
            <ThemedText themeColor="textSecondary" style={styles.centered}>
              {error ? `Öneriler yüklenemedi: ${error}` : 'Rotan hazırlanıyor...'}
            </ThemedText>
          ) : !route ? (
            <ThemedText themeColor="textSecondary" style={styles.centered}>
              Rota kurmak için yeterli mekan yok.
            </ThemedText>
          ) : (
            <>
              {route.ids.map((id, index) => {
                const location = data.locationsById.get(id);
                if (!location) return null;
                const leg = index > 0 ? route.estimate.legs[index - 1] : null;
                return (
                  <FadeInItem key={`${seed}-${id}`} index={index}>
                    {leg ? (
                      <View style={styles.leg}>
                        <Ionicons
                          name={leg.mode === 'yürüyüş' ? 'walk-outline' : 'bus-outline'}
                          size={14}
                          color={theme.textSecondary}
                        />
                        <ThemedText type="caption" themeColor="textSecondary">
                          {leg.mode === 'yürüyüş' ? 'Yürüyüş' : 'Toplu taşıma'} · {formatMinutes(leg.minutes)}
                        </ThemedText>
                      </View>
                    ) : null}
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => router.push({ pathname: '/location/[id]', params: { id } })}
                      style={({ pressed }) => pressed && styles.pressed}
                    >
                      <Card style={styles.card}>
                        <View style={styles.cardHead}>
                          <View style={[styles.number, { backgroundColor: theme.cta }]}>
                            <ThemedText type="smallBold" style={{ color: theme.onCta }}>
                              {index + 1}
                            </ThemedText>
                          </View>
                          <View style={styles.flex}>
                            <ThemedText type="defaultSemiBold">{location.name}</ThemedText>
                            <ThemedText type="caption" themeColor="textSecondary">
                              {[location.category, location.district].filter(Boolean).join(' · ')}
                            </ThemedText>
                          </View>
                        </View>
                        {(reasonsById.get(id)?.reasons ?? []).slice(0, 2).map((reason) => (
                          <ThemedText key={reason} type="small" themeColor="textSecondary">
                            • {reason}
                          </ThemedText>
                        ))}
                      </Card>
                    </Pressable>
                  </FadeInItem>
                );
              })}

              <ThemedText type="small" themeColor="textSecondary" style={styles.centered}>
                Toplam yaklaşık {formatMinutes(route.estimate.totalMinutes)} ·{' '}
                {route.estimate.walkKm.toFixed(1)} km yürüyüş
              </ThemedText>
              <Button title="Bu rotayı planla" onPress={plan} />
              <Button title="Başka bir sürpriz" variant="outline" onPress={() => setSeed((s) => s + 1)} />
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { ...ContentColumn, flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.six },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  weather: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.medium,
  },
  flex: { flex: 1 },
  stopsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  stopChip: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  card: { gap: Spacing.one },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  leg: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, paddingLeft: Spacing.four, paddingBottom: Spacing.two },
  centered: { textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
