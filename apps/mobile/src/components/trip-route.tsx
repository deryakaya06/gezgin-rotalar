import { useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { estimateTrip, formatMinutes, WALKING_DETOUR, type Location, type WithId } from '@repo/shared';

import { RouteMap } from '@/components/route-map';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { RouteColors, Spacing } from '@/constants/theme';
import { useRouteAnimation } from '@/hooks/use-route-animation';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import type { MapRoute } from '@/utils/route';

const km = (value: number) => value.toLocaleString('tr-TR', { maximumFractionDigits: 1 });

function AnimatedRoute({ route }: { route: MapRoute }) {
  const routes = useMemo(() => [route], [route]);
  const { paths, canReplay, replay } = useRouteAnimation(routes);
  return (
    <>
      <RouteMap routes={routes} paths={paths} style={styles.map} />
      {canReplay ? (
        <Button title="Rotayı Tekrar Oynat" variant="outline" size="small" onPress={replay} style={styles.center} />
      ) : null}
    </>
  );
}

/**
 * Planlanan gezinin rotası: duraklar verilen sırayla haritada çizilir, tahmini toplam süre
 * (duraklar arası geçiş + mekanlarda geçen süre) özetlenir. showStops ise durak sırası
 * aradaki geçiş süreleriyle listelenir.
 */
export function TripRoute({
  stops,
  showStops = false,
  children,
}: {
  stops: WithId<Location>[];
  showStops?: boolean;
  /** Özet kartının altına eklenecek düğmeler (ör. "En iyi sıraya diz"). */
  children?: ReactNode;
}) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const color = RouteColors[scheme === 'dark' ? 'dark' : 'light'][0];
  const estimate = useMemo(() => estimateTrip(stops), [stops]);
  const route = useMemo<MapRoute>(
    () => ({
      id: 'plan',
      name: 'Plan',
      color,
      stops: stops.flatMap((l) =>
        l.coordinates ? [{ locationId: l.id, name: l.name, coordinates: l.coordinates }] : []
      ),
    }),
    [stops, color]
  );
  if (stops.length === 0) return null;
  const missing = stops.length - route.stops.length;

  return (
    <View style={styles.wrap}>
      {route.stops.length > 0 ? (
        <AnimatedRoute key={route.stops.map((s) => s.locationId).join('>')} route={route} />
      ) : null}

      <Card style={styles.summary}>
        <View style={styles.row}>
          <Ionicons name="time-outline" size={22} color={theme.primary} />
          <View style={styles.flex}>
            <ThemedText type="defaultSemiBold">Tahmini süre: {formatMinutes(estimate.totalMinutes)}</ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">
              Yolda {formatMinutes(estimate.travelMinutes)} · mekanlarda {formatMinutes(estimate.visitMinutes)}
            </ThemedText>
          </View>
        </View>
        {estimate.walkKm + estimate.transitKm > 0 ? (
          <ThemedText type="caption" themeColor="textSecondary">
            {estimate.walkKm > 0 ? `≈ ${km(estimate.walkKm * WALKING_DETOUR)} km yürüyüş` : ''}
            {estimate.walkKm > 0 && estimate.transitKm > 0 ? ' · ' : ''}
            {estimate.transitKm > 0 ? `≈ ${km(estimate.transitKm * WALKING_DETOUR)} km toplu taşıma` : ''}
          </ThemedText>
        ) : null}
        {missing > 0 ? (
          <ThemedText type="caption" themeColor="textSecondary">
            Konumu olmayan {missing} durak haritada ve yol süresinde yok.
          </ThemedText>
        ) : null}
        {children}
      </Card>

      {showStops ? (
        <View>
          {stops.map((location, index) => {
            const leg = index > 0 ? estimate.legs[index - 1] : null;
            return (
              <View key={location.id}>
                {leg ? (
                  <View style={styles.leg}>
                    <Ionicons
                      name={leg.mode === 'yürüyüş' ? 'walk-outline' : 'bus-outline'}
                      size={14}
                      color={theme.textSecondary}
                    />
                    <ThemedText type="caption" themeColor="textSecondary">
                      {leg.mode} · {formatMinutes(leg.minutes)} · {km(leg.km * WALKING_DETOUR)} km
                    </ThemedText>
                  </View>
                ) : null}
                <View style={styles.stop}>
                  <View style={[styles.badge, { backgroundColor: color }]}>
                    <ThemedText type="smallBold" style={{ color: theme.onPrimary }}>
                      {index + 1}
                    </ThemedText>
                  </View>
                  <View style={styles.flex}>
                    <ThemedText type="small">{location.name}</ThemedText>
                    <ThemedText type="caption" themeColor="textSecondary">
                      {[location.category, location.district].filter(Boolean).join(' · ')}
                    </ThemedText>
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  map: { height: 240 },
  center: { alignSelf: 'center' },
  summary: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  flex: { flex: 1 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.one },
  badge: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  leg: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, marginLeft: 6, paddingVertical: 2 },
});
