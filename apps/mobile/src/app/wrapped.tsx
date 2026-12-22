import { useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Sharing from 'expo-sharing';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import {
  BADGES,
  COLLECTIONS,
  computeWrapped,
  type CheckIn,
  type FirestoreTimestamp,
  type WrappedCheckIn,
} from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { FadeInItem } from '@/components/ui/motion';
import { Colors, ContentColumn, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { db } from '@/firebase';
import { useTheme } from '@/hooks/use-theme';
import { fetchLocations } from '@/services/locations';
import { fetchUsers } from '@/services/users';

const HISTORY_LIMIT = 1000;
/** Paylaşım kartı her temada aynı görünür (açık Pastel palet). */
const CARD = Colors.light;

type Fact = { icon: ComponentProps<typeof Ionicons>['name']; title: string; body: string };

type Loaded = {
  checkIns: WrappedCheckIn[];
  locations: Map<string, { category?: string; district?: string }>;
  badges: { id: string; earnedAt: number }[];
};

/** /wrapped — Gezgin Wrapped: yılın özeti ve paylaşılabilir kart. */
export default function WrappedScreen() {
  const { user, profile } = useAuth();
  const theme = useTheme();
  const uid = user?.uid;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState('');
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [companion, setCompanion] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const cardRef = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    Promise.all([
      getDocs(
        query(
          collection(db, COLLECTIONS.checkIns),
          where('userId', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(HISTORY_LIMIT)
        )
      ),
      fetchLocations(),
      getDocs(collection(db, COLLECTIONS.users, uid, 'badges')),
    ])
      .then(([checkInSnap, locations, badgeSnap]) => {
        if (cancelled) return;
        setLoaded({
          checkIns: checkInSnap.docs.flatMap((d) => {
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
                    taggedUserIds: data.taggedUserIds,
                  },
                ]
              : [];
          }),
          locations: new Map(locations.map((l) => [l.id, { category: l.category, district: l.district }])),
          badges: badgeSnap.docs.flatMap((d) => {
            const at = (d.get('earnedAt') as FirestoreTimestamp | undefined)?.toDate?.().getTime();
            return at ? [{ id: d.id, earnedAt: at }] : [];
          }),
        });
      })
      .catch((e: Error) => {
        if (!cancelled) setError('Özet yüklenemedi: ' + e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const years = useMemo(() => {
    const set = new Set((loaded?.checkIns ?? []).map((c) => new Date(c.time).getFullYear()));
    set.add(new Date().getFullYear());
    return [...set].sort((a, b) => b - a);
  }, [loaded]);

  const wrapped = useMemo(
    () => (loaded ? computeWrapped(loaded.checkIns, loaded.locations, year) : null),
    [loaded, year]
  );
  const yearBadges = useMemo(
    () =>
      (loaded?.badges ?? [])
        .filter((b) => new Date(b.earnedAt).getFullYear() === year)
        .flatMap((b) => BADGES.find((def) => def.id === b.id) ?? []),
    [loaded, year]
  );

  const companionId = wrapped?.topCompanion?.userId;
  useEffect(() => {
    if (!companionId) return;
    let cancelled = false;
    fetchUsers([companionId])
      .then(([person]) => {
        if (!cancelled) setCompanion(person?.displayName ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [companionId]);

  async function share() {
    setShareMessage('');
    if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) {
      setShareMessage('Bu cihazda paylaşım desteklenmiyor; ekran görüntüsü alabilirsin.');
      return;
    }
    setSharing(true);
    try {
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `Gezgin Wrapped ${year}` });
    } catch (e) {
      setShareMessage('Kart paylaşılamadı: ' + (e as Error).message);
    } finally {
      setSharing(false);
    }
  }

  const empty = wrapped && wrapped.stats.checkIns === 0;
  const topPlace = wrapped?.stats.topPlaces[0];
  const topDistrict = wrapped?.stats.topDistricts[0];
  const companionName = wrapped?.topCompanion ? companion : null;

  const facts = wrapped
    ? [
        topPlace && {
          icon: 'heart-outline',
          title: 'En sevdiğin yer',
          body: `${topPlace.label} · ${topPlace.count} kez`,
        },
        topDistrict && {
          icon: 'map-outline',
          title: 'En çok gezdiğin ilçe',
          body: `${topDistrict.label} · ${topDistrict.count} check-in`,
        },
        wrapped.busiestMonth && {
          icon: 'calendar-outline',
          title: 'En hareketli ayın',
          body: `${wrapped.busiestMonth.label} · ${wrapped.busiestMonth.count} check-in`,
        },
        wrapped.stats.longestStreak > 1 && {
          icon: 'flame-outline',
          title: 'En uzun serin',
          body: `${wrapped.stats.longestStreak} gün üst üste`,
        },
        wrapped.nightCheckIns > 0 && {
          icon: 'moon-outline',
          title: 'Gece kuşu anların',
          body: `${wrapped.nightCheckIns} check-in gece 22.00'den sonra`,
        },
        companionName && {
          icon: 'people-outline',
          title: 'En sık birlikte gezdiğin',
          body: `${companionName} · ${wrapped.topCompanion!.count} kez`,
        },
        wrapped.newPlaces > 0 && {
          icon: 'compass-outline',
          title: 'İlk kez gittiğin yerler',
          body: `${wrapped.newPlaces} yeni mekan · şehrin %${wrapped.explored}'ini gezdin`,
        },
        yearBadges.length > 0 && {
          icon: 'ribbon-outline',
          title: 'Bu yıl kazandığın rozetler',
          body: yearBadges.map((b) => b.title).join(', '),
        },
      ].filter((fact): fact is Fact => !!fact)
    : [];

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <ThemedText type="subtitle">Gezgin Wrapped</ThemedText>
          {years.length > 1 ? (
            <View style={styles.years}>
              {years.map((y) => (
                <Chip key={y} label={String(y)} selected={year === y} onPress={() => setYear(y)} />
              ))}
            </View>
          ) : null}

          {!wrapped ? (
            <ThemedText themeColor="textSecondary">{error || 'Yılın hazırlanıyor...'}</ThemedText>
          ) : empty ? (
            <ThemedText themeColor="textSecondary">
              {year} yılında henüz check-in yok. İlk check-in&apos;inle özetin burada şekillenmeye başlar.
            </ThemedText>
          ) : (
            <>
              <View ref={cardRef} collapsable={false} style={[styles.card, { backgroundColor: CARD.background }]}>
                <View style={[styles.blob, styles.blobTop, { backgroundColor: CARD.highlightSoft }]} />
                <View style={[styles.blob, styles.blobBottom, { backgroundColor: CARD.primarySoft }]} />
                <ThemedText type="smallBold" style={{ color: CARD.primary }}>
                  GEZGİN WRAPPED · {year}
                </ThemedText>
                <ThemedText type="caption" style={{ color: CARD.textSecondary }}>
                  {profile?.displayName ?? 'Gezgin'}
                </ThemedText>
                <ThemedText type="title" style={[styles.persona, { color: CARD.text }]}>
                  {wrapped.persona.title}
                </ThemedText>
                <ThemedText type="small" style={{ color: CARD.textSecondary }}>
                  {wrapped.persona.description}
                </ThemedText>
                <View style={styles.grid}>
                  <Stat value={wrapped.stats.checkIns} label="check-in" />
                  <Stat value={wrapped.stats.places} label="mekan" />
                  <Stat value={wrapped.stats.districts} label="ilçe" />
                  <Stat value={wrapped.stats.points} label="puan" />
                </View>
                {topPlace ? (
                  <ThemedText type="small" style={{ color: CARD.text }}>
                    ♥ En sevdiğin yer: <ThemedText type="smallBold" style={{ color: CARD.text }}>{topPlace.label}</ThemedText>
                  </ThemedText>
                ) : null}
                {wrapped.busiestMonth ? (
                  <ThemedText type="small" style={{ color: CARD.text }}>
                    ★ En hareketli ay: <ThemedText type="smallBold" style={{ color: CARD.text }}>{wrapped.busiestMonth.label}</ThemedText>
                  </ThemedText>
                ) : null}
                <View style={styles.cardFooter}>
                  <View style={[styles.logo, { backgroundColor: CARD.cta }]}>
                    <Ionicons name="location" size={14} color={CARD.onCta} />
                  </View>
                  <ThemedText type="smallBold" style={{ color: CARD.text }}>
                    Gezgin Rotalar
                  </ThemedText>
                </View>
              </View>

              <Button title={sharing ? 'Hazırlanıyor...' : 'Kartı paylaş'} onPress={share} disabled={sharing} />
              {shareMessage ? <ThemedText type="small" themeColor="textSecondary">{shareMessage}</ThemedText> : null}

              {facts.map((fact, index) => (
                <FadeInItem key={fact.title} index={index}>
                  <Card style={styles.fact}>
                    <View style={[styles.factIcon, { backgroundColor: theme.highlightSoft }]}>
                      <Ionicons name={fact.icon} size={20} color={theme.highlight} />
                    </View>
                    <View style={styles.factText}>
                      <ThemedText type="caption" themeColor="textSecondary">
                        {fact.title}
                      </ThemedText>
                      <ThemedText type="defaultSemiBold">{fact.body}</ThemedText>
                    </View>
                  </Card>
                </FadeInItem>
              ))}
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={[styles.stat, { backgroundColor: CARD.surface }]}>
      <ThemedText type="subtitle" style={{ color: CARD.primary }}>
        {value}
      </ThemedText>
      <ThemedText type="caption" style={{ color: CARD.textSecondary }}>
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { ...ContentColumn, flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.three, paddingBottom: Spacing.six },
  years: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  card: {
    aspectRatio: 9 / 14,
    borderRadius: Radius.large,
    padding: Spacing.four,
    gap: Spacing.two,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130 },
  blobTop: { top: -110, right: -90 },
  blobBottom: { bottom: -130, left: -100 },
  persona: { marginTop: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginVertical: Spacing.two },
  stat: {
    width: '47%',
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: Spacing.two,
    borderRadius: Radius.medium,
  },
  cardFooter: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginTop: Spacing.three },
  logo: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  fact: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  factIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  factText: { flex: 1 },
});
