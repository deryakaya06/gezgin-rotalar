import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { eventsInRange, type CultureEvent } from '@repo/shared';

import { EventRow } from '@/components/event-row';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Spacing } from '@/constants/theme';
import { useCultureEvents } from '@/hooks/use-culture-events';
import { useTheme } from '@/hooks/use-theme';

const VISIBLE = 4;

/** Plan notuna eklenen satır, ör. "20:00 Gölge – Üsküdar Kerem Yılmazer Sahnesi". */
export function eventNoteLine(event: CultureEvent) {
  return `${event.time ? `${event.time} ` : ''}${event.title} – ${event.venue}`;
}

/**
 * Gezi planlama: planın gününde İstanbul'da sahnelenen oyunlar ve açık sergiler.
 * Durakların ilçelerindekiler ve bileti olanlar önce gelir; "+" etkinliği plan notuna ekler.
 */
export function PlanEventsCard({ date, districts, onAddToNote }: {
  /** Planın günü, 'YYYY-MM-DD'. */
  date: string;
  /** Seçili durakların ilçeleri. */
  districts: string[];
  onAddToNote: (event: CultureEvent) => void;
}) {
  const theme = useTheme();
  const router = useRouter();
  const { available, events, loading, error } = useCultureEvents();

  if (!available) return null;

  const near = new Set(districts);
  const onDay = eventsInRange(events, date, date);
  const ranked = [...onDay].sort(
    (a, b) =>
      Number(near.has(b.district ?? '')) - Number(near.has(a.district ?? '')) ||
      Number(!!a.soldOut) - Number(!!b.soldOut)
  );
  const nearCount = onDay.filter((e) => near.has(e.district ?? '')).length;
  const plays = onDay.filter((e) => e.kind === 'tiyatro').length;

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="ticket-outline" size={20} color={theme.primary} />
        <View style={styles.flex}>
          <ThemedText type="defaultSemiBold">O gün İstanbul&apos;da</ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            {loading
              ? 'Tiyatro ve sergi programı yükleniyor...'
              : error
                ? error
                : onDay.length === 0
                  ? 'Bu gün için oyun ya da sergi bulunamadı.'
                  : `${plays} oyun, ${onDay.length - plays} sergi` +
                    (nearCount ? ` · ${nearCount} tanesi durakların olduğu ilçelerde` : '')}
          </ThemedText>
        </View>
      </View>

      {ranked.slice(0, VISIBLE).map((event) => (
        <View key={event.id} style={styles.row}>
          <View style={styles.flex}>
            <EventRow event={event} compact />
          </View>
          <Pressable
            onPress={() => onAddToNote(event)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`${event.title} etkinliğini plan notuna ekle`}
          >
            <Ionicons name="add-circle-outline" size={24} color={theme.primary} />
          </Pressable>
        </View>
      ))}

      {onDay.length > 0 ? (
        <Pressable
          onPress={() => router.push({ pathname: '/events', params: { date } })}
          accessibilityRole="button"
          hitSlop={6}
        >
          <ThemedText type="smallBold" style={{ color: theme.primary }}>
            {onDay.length > VISIBLE ? `Tümünü gör (${onDay.length})` : 'Tiyatro ve sergilere git'} →
          </ThemedText>
        </Pressable>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two },
  header: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
