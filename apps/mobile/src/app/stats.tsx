import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import {
  COLLECTIONS,
  computeVisitStats,
  suggestUsers,
  tasteProfile,
  tasteShares,
  type CheckIn,
  type CountRow,
  type StatsCheckIn,
} from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/ui/back-button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { ContentColumn, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { db } from '@/firebase';
import { useRecommender } from '@/hooks/use-recommender';
import { useTheme } from '@/hooks/use-theme';
import { fetchUsers } from '@/services/users';

/** İstatistik için bakılan en fazla check-in. */
const HISTORY_LIMIT = 500;
const BAR_HEIGHT = 120;

const describe = (rows: CountRow[], unit = '') =>
  rows.map((r) => `${r.label} ${r.count}${unit}`).join(', ');

function StatTile({ value, label }: { value: string | number; label: string }) {
  return (
    <Card style={styles.tile} accessibilityLabel={`${label}: ${value}`}>
      <ThemedText type="subtitle">{value}</ThemedText>
      <ThemedText type="caption" themeColor="textSecondary">
        {label}
      </ThemedText>
    </Card>
  );
}

/** Yatay çubuklar: kategori/ilçe gibi adlandırılmış miktarlar. Değer her çubuğun yanında yazar. */
function HorizontalBars({ rows, format = (n) => String(n) }: { rows: CountRow[]; format?: (n: number) => string }) {
  const theme = useTheme();
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <View style={styles.hBars}>
      {rows.map((row) => (
        <View key={row.label} style={styles.hRow}>
          <ThemedText type="small" style={styles.hLabel} numberOfLines={1}>
            {row.label}
          </ThemedText>
          <View style={styles.hTrack}>
            <View
              style={[
                styles.hBar,
                { width: `${(row.count / max) * 100}%`, backgroundColor: theme.primary },
              ]}
            />
          </View>
          <ThemedText type="smallBold" style={styles.hValue}>
            {format(row.count)}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

/** Dikey çubuklar: aylar, hafta günleri gibi sıralı kategoriler. Sıfır olmayan değer çubuğun üstünde yazar. */
function VerticalBars({ rows }: { rows: CountRow[] }) {
  const theme = useTheme();
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <View style={styles.vChart}>
      <View style={[styles.vPlot, { borderBottomColor: theme.border }]}>
        {rows.map((row) => (
          <View key={row.label} style={styles.vColumn}>
            {row.count > 0 ? (
              <ThemedText type="caption" themeColor="textSecondary">
                {row.count}
              </ThemedText>
            ) : null}
            <View
              style={[
                styles.vBar,
                {
                  height: row.count > 0 ? Math.max(3, (row.count / max) * BAR_HEIGHT) : 0,
                  backgroundColor: theme.primary,
                },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.vLabels}>
        {rows.map((row) => (
          <ThemedText key={row.label} type="caption" themeColor="textSecondary" style={styles.vLabel} numberOfLines={1}>
            {row.label.split(' ')[0]}
          </ThemedText>
        ))}
      </View>
    </View>
  );
}

function Table({ rows, format = (n) => String(n) }: { rows: CountRow[]; format?: (n: number) => string }) {
  const theme = useTheme();
  return (
    <View>
      {rows.map((row) => (
        <View key={row.label} style={[styles.tableRow, { borderBottomColor: theme.border }]}>
          <ThemedText type="small">{row.label}</ThemedText>
          <ThemedText type="smallBold">{format(row.count)}</ThemedText>
        </View>
      ))}
    </View>
  );
}

function Section({
  title,
  note,
  summary,
  children,
}: {
  title: string;
  note?: string;
  summary: string;
  children: React.ReactNode;
}) {
  return (
    <Card style={styles.section} accessible accessibilityLabel={`${title}. ${summary}`}>
      <ThemedText type="defaultSemiBold">{title}</ThemedText>
      {note ? (
        <ThemedText type="caption" themeColor="textSecondary">
          {note}
        </ThemedText>
      ) : null}
      {children}
    </Card>
  );
}

/** /stats — kullanıcının ziyaret istatistikleri ve öneri modelinin onun hakkında öğrendikleri. */
export default function StatsScreen() {
  const { user, profile } = useAuth();
  const uid = user?.uid;
  const { data: recommender } = useRecommender();
  const [checkIns, setCheckIns] = useState<StatsCheckIn[] | null>(null);
  const [error, setError] = useState('');
  const [asTable, setAsTable] = useState(false);
  const [twinName, setTwinName] = useState<string | null>(null);

  useEffect(() => {
    if (!uid) return;
    getDocs(
      query(
        collection(db, COLLECTIONS.checkIns),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(HISTORY_LIMIT)
      )
    )
      .then((snapshot) =>
        setCheckIns(
          snapshot.docs.flatMap((d) => {
            const data = d.data() as CheckIn;
            const time = data.createdAt?.toDate?.().getTime();
            return time
              ? [
                  {
                    locationId: data.locationId,
                    locationName: data.locationName,
                    time,
                    points: data.points,
                    likeCount: data.likeCount,
                    commentCount: data.commentCount,
                  },
                ]
              : [];
          })
        )
      )
      .catch((e: Error) => setError('Check-in geçmişi yüklenemedi: ' + e.message));
  }, [uid]);

  const stats = useMemo(
    () => (checkIns ? computeVisitStats(checkIns, recommender?.locationsById ?? new Map()) : null),
    [checkIns, recommender]
  );

  // Öneri modelinin zevk profili ve en çok benzediğin gezgin.
  const taste = useMemo(() => {
    if (!recommender || !uid) return null;
    const row = recommender.model.matrix.get(uid);
    const profileVector = tasteProfile(row, recommender.model.itemVectors);
    return {
      categories: tasteShares(profileVector, 'cat:').slice(0, 4),
      twin: suggestUsers(recommender.model, uid, { limit: 1 })[0] ?? null,
    };
  }, [recommender, uid]);

  const twinId = taste?.twin?.id;
  useEffect(() => {
    if (!twinId) return;
    fetchUsers([twinId])
      .then(([u]) => setTwinName(u?.displayName ?? null))
      .catch(() => setTwinName(null));
  }, [twinId]);

  const percent = (share: number) => `%${Math.round(share * 100)}`;
  const tasteRows: CountRow[] = (taste?.categories ?? []).map((c) => ({
    label: c.label,
    count: Math.round(c.share * 100),
  }));

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <View style={styles.titleRow}>
            <ThemedText type="subtitle">İstatistiklerim</ThemedText>
            <Chip label="Tablo" selected={asTable} onPress={() => setAsTable((v) => !v)} />
          </View>

          {error ? <ThemedText themeColor="textSecondary">{error}</ThemedText> : null}
          {!stats && !error ? <ThemedText themeColor="textSecondary">Yükleniyor...</ThemedText> : null}

          {stats && stats.checkIns === 0 ? (
            <ThemedText themeColor="textSecondary">
              Henüz check-in yapmadın. İlk ziyaretinden sonra istatistiklerin burada görünür.
            </ThemedText>
          ) : null}

          {stats && stats.checkIns > 0 ? (
            <>
              <View style={styles.tiles}>
                <StatTile value={stats.checkIns} label="Check-in" />
                <StatTile value={stats.places} label="Farklı mekan" />
                <StatTile value={stats.districts} label="İlçe" />
              </View>
              <View style={styles.tiles}>
                <StatTile value={profile?.totalPoints ?? stats.points} label="Puan" />
                <StatTile value={stats.likes} label="Beğeni aldın" />
                <StatTile value={`${stats.longestStreak} gün`} label="En uzun seri" />
              </View>

              <Section
                title="Son 6 ay"
                note="Aylık check-in sayısı"
                summary={describe(stats.months)}
              >
                {asTable ? <Table rows={stats.months} /> : <VerticalBars rows={stats.months} />}
              </Section>

              <Section title="Kategoriler" note="Hangi tür yerlere gittin" summary={describe(stats.categories)}>
                {asTable ? <Table rows={stats.categories} /> : <HorizontalBars rows={stats.categories} />}
              </Section>

              <Section title="En çok gittiğin ilçeler" summary={describe(stats.topDistricts)}>
                {asTable ? <Table rows={stats.topDistricts} /> : <HorizontalBars rows={stats.topDistricts} />}
              </Section>

              <Section title="Haftanın günleri" note="Hangi gün daha çok geziyorsun" summary={describe(stats.weekdays)}>
                {asTable ? <Table rows={stats.weekdays} /> : <VerticalBars rows={stats.weekdays} />}
              </Section>

              {stats.topPlaces.length > 0 ? (
                <Section title="Favori mekanların" summary={describe(stats.topPlaces, ' ziyaret')}>
                  <Table rows={stats.topPlaces} format={(n) => `${n} ziyaret`} />
                </Section>
              ) : null}
            </>
          ) : null}

          {taste && tasteRows.length > 0 ? (
            <Section
              title="Öneri modeli seni nasıl tanıyor?"
              note="Ziyaretlerinden çıkarılan zevk profili (eski ziyaretlerin etkisi zamanla azalır)"
              summary={taste.categories.map((c) => `${c.label} ${percent(c.share)}`).join(', ')}
            >
              {asTable ? (
                <Table rows={tasteRows} format={(n) => `%${n}`} />
              ) : (
                <HorizontalBars rows={tasteRows} format={(n) => `%${n}`} />
              )}
              {taste.twin && twinName ? (
                <ThemedText type="small" themeColor="textSecondary">
                  Sana en çok benzeyen gezgin: <ThemedText type="smallBold">{twinName}</ThemedText> (
                  {taste.twin.reason}, benzerlik {percent(taste.twin.score)})
                </ThemedText>
              ) : null}
            </Section>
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
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tiles: { flexDirection: 'row', gap: Spacing.two },
  tile: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: Spacing.three, paddingHorizontal: Spacing.one },
  section: { gap: Spacing.two },
  hBars: { gap: 2 },
  hRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingVertical: 3 },
  hLabel: { width: 92 },
  hTrack: { flex: 1, height: 12, justifyContent: 'center' },
  hBar: { height: 12, borderTopRightRadius: 4, borderBottomRightRadius: 4, minWidth: 2 },
  hValue: { width: 40, textAlign: 'right' },
  vChart: { gap: Spacing.one },
  vPlot: {
    height: BAR_HEIGHT + 20,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  vColumn: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  vBar: { width: '70%', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  vLabels: { flexDirection: 'row', gap: 2 },
  vLabel: { flex: 1, textAlign: 'center' },
  tableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
});
