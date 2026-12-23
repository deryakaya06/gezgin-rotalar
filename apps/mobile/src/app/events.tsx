import { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { eventsInRange, type CultureEventKind } from '@repo/shared';

import { EventRow } from '@/components/event-row';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/ui/back-button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { ContentColumn, Spacing } from '@/constants/theme';
import { useCultureEvents } from '@/hooks/use-culture-events';
import { useTheme } from '@/hooks/use-theme';
import { dayKey } from '@/utils/route';

/** Gün seçicide gösterilen gün sayısı (bugün dahil). */
const DAY_COUNT = 21;
const KINDS: { key: CultureEventKind | 'hepsi'; label: string }[] = [
  { key: 'hepsi', label: 'Tümü' },
  { key: 'tiyatro', label: 'Tiyatro' },
  { key: 'sergi', label: 'Sergi' },
];

function upcomingDays(count: number) {
  const start = new Date();
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const label =
      i === 0
        ? 'Bugün'
        : i === 1
          ? 'Yarın'
          : date.toLocaleDateString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short' });
    return { key: dayKey(date), label };
  });
}

/** /events?date=2026-12-26 — İstanbul'daki tiyatro ve sergiler, gün gün. */
export default function EventsScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ date?: string }>();
  const days = useMemo(() => upcomingDays(DAY_COUNT), []);
  const [date, setDate] = useState(
    params.date && params.date >= days[0].key ? params.date : days[0].key
  );
  const [kind, setKind] = useState<CultureEventKind | 'hepsi'>('hepsi');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const { available, events, failedSources, fetchedAt, loading, updating, error, refreshing, refresh } =
    useCultureEvents();

  // Plan tarihi seçicinin dışındaysa o gün de listeye eklenir.
  const dayOptions = days.some((d) => d.key === date)
    ? days
    : [...days, { key: date, label: new Date(`${date}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) }];

  const onDay = eventsInRange(events, date, date).filter(
    (e) => (kind === 'hepsi' || e.kind === kind) && (!onlyAvailable || !e.soldOut)
  );
  const plays = onDay.filter((e) => e.kind === 'tiyatro');
  const exhibitions = onDay.filter((e) => e.kind === 'sergi');

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.primary} />}
        >
          <BackButton />
          <ThemedText type="subtitle">Tiyatro ve Sergiler</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            İstanbul&apos;daki oyun ve sergiler, İBB Şehir Tiyatroları ve İBB Kültür AŞ&apos;nin güncel
            programından. Dokununca bilet ve ayrıntı sayfası açılır.
          </ThemedText>

          {!available ? (
            <Card>
              <ThemedText type="small" themeColor="textSecondary">
                Etkinlikler yalnızca mobil uygulamada gösterilebiliyor; kaynak siteler tarayıcıdan gelen
                isteklere izin vermiyor.
              </ThemedText>
            </Card>
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {dayOptions.map((d) => (
                  <Chip key={d.key} label={d.label} selected={d.key === date} onPress={() => setDate(d.key)} />
                ))}
              </ScrollView>
              <View style={styles.chipRow}>
                {KINDS.map((k) => (
                  <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />
                ))}
                <Chip label="Bilet var" selected={onlyAvailable} onPress={() => setOnlyAvailable((v) => !v)} />
              </View>

              {loading ? (
                <ThemedText themeColor="textSecondary">Program yükleniyor...</ThemedText>
              ) : error ? (
                <ThemedText style={{ color: theme.danger }}>{error}</ThemedText>
              ) : (
                <>
                  {updating ? (
                    <ThemedText type="caption" themeColor="textSecondary">
                      Program güncelleniyor...
                    </ThemedText>
                  ) : null}
                  {plays.length > 0 ? (
                    <View>
                      <ThemedText type="heading">Sahnede ({plays.length})</ThemedText>
                      {plays.map((e) => <EventRow key={e.id} event={e} />)}
                    </View>
                  ) : null}
                  {exhibitions.length > 0 ? (
                    <View>
                      <ThemedText type="heading">Açık sergiler ({exhibitions.length})</ThemedText>
                      {exhibitions.map((e) => <EventRow key={e.id} event={e} />)}
                    </View>
                  ) : null}
                  {onDay.length === 0 && !updating ? (
                    <ThemedText themeColor="textSecondary">
                      Bu gün için {kind === 'sergi' ? 'sergi' : kind === 'tiyatro' ? 'oyun' : 'etkinlik'} bulunamadı.
                      Şehir Tiyatroları programı bu ay ve gelecek ay için yayınlanır.
                    </ThemedText>
                  ) : null}
                </>
              )}

              {fetchedAt ? (
                <ThemedText type="caption" themeColor="textSecondary">
                  Kaynak: İBB Şehir Tiyatroları, İBB Kültür AŞ · son güncelleme{' '}
                  {fetchedAt.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} · yenilemek için
                  aşağı çek
                  {failedSources.length ? `\n${failedSources.join(', ')} şu an alınamadı.` : ''}
                </ThemedText>
              ) : null}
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
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  chips: { gap: Spacing.two },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
