import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import {
  COLLECTIONS,
  type CheckIn,
  type Coordinates,
  type PlannedTrip,
  type UserProfile,
  type WithId,
} from '@repo/shared';

import { RouteMap } from '@/components/route-map';
import { ThemedCalendar } from '@/components/themed-calendar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { ContentColumn, RouteColors, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { db } from '@/firebase';
import { useRouteAnimation } from '@/hooks/use-route-animation';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { fetchDayCheckIns } from '@/services/checkins';
import { fetchLocations } from '@/services/locations';
import {
  deletePlannedTrip,
  leaveTrip,
  respondToTripInvite,
  subscribePlannedTrips,
  type TripLists,
} from '@/services/trips';
import { fetchFollowList, fetchUsers } from '@/services/users';
import { confirmAction } from '@/utils/confirm';
import { dayKey, groupCheckInsByDay, routeStops, type MapRoute } from '@/utils/route';

/** Haritada kullanıcının yanında en fazla bu kadar kişi gösterilir (renk sayısı). */
const MAX_COMPANIONS = RouteColors.light.length - 1;

function formatDay(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    weekday: 'long',
  });
}

/** Seçili günün rotaları. Gün veya kişiler değişince key ile yeniden kurulur, animasyon baştan oynar. */
function DayRoute({ routes }: { routes: MapRoute[] }) {
  const { paths, canReplay, replay } = useRouteAnimation(routes);

  return (
    <>
      <RouteMap routes={routes} paths={paths} style={styles.map} />
      {routes.length > 1 ? (
        <View style={styles.legend}>
          {routes.map((route) => (
            <View key={route.id} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: route.color }]} />
              <ThemedText type="caption" themeColor="textSecondary">
                {route.name} · {route.stops.length} durak
              </ThemedText>
            </View>
          ))}
        </View>
      ) : null}
      {canReplay ? (
        <Button title="Rotayı Tekrar Oynat" variant="outline" size="small" onPress={replay} style={styles.replay} />
      ) : null}
    </>
  );
}

export default function CalendarScreen() {
  const { user, profile } = useAuth();
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string }>();
  const uid = user?.uid;
  const palette = RouteColors[scheme === 'dark' ? 'dark' : 'light'];
  const [checkIns, setCheckIns] = useState<WithId<CheckIn>[]>([]);
  const [tripLists, setTripLists] = useState<TripLists>({ own: [], joined: [], invites: [] });
  const [names, setNames] = useState<Record<string, string>>({});
  const [responding, setResponding] = useState<string | null>(null);
  const [coordinatesById, setCoordinatesById] = useState<ReadonlyMap<string, Coordinates>>(new Map());
  const [following, setFollowing] = useState<WithId<UserProfile>[]>([]);
  const [companionIds, setCompanionIds] = useState<string[]>([]);
  const [companionData, setCompanionData] = useState<{
    key: string;
    byId: Record<string, WithId<CheckIn>[]>;
  } | null>(null);
  const validDate = (value?: string) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null);
  const [picked, setPicked] = useState<string | null>(validDate(params.date));
  // Plan kaydedilip takvime dönülünce gelen tarih (date parametresi) seçili gün olur.
  const [seenDate, setSeenDate] = useState(params.date);
  if (params.date !== seenDate) {
    setSeenDate(params.date);
    if (validDate(params.date)) setPicked(validDate(params.date));
  }
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(
        collection(db, COLLECTIONS.checkIns),
        where('userId', '==', uid),
        orderBy('createdAt', 'desc')
      ),
      (snapshot) => {
        setCheckIns(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as CheckIn) })));
        setLoading(false);
      },
      (e) => {
        setError('Takvim yüklenemedi: ' + e.message);
        setLoading(false);
      }
    );
  }, [uid]);

  // Bu ekran açıkken yeni bir plan kaydedilirse takvim o planın gününe geçer; yoksa plan
  // başka bir güne kaydedildiğinde listede görünmez ve kaybolmuş sanılır.
  const knownTripIds = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!uid) return;
    knownTripIds.current = null;
    return subscribePlannedTrips(
      uid,
      (lists) => {
        const known = knownTripIds.current;
        const added = known ? lists.own.find((trip) => !known.has(trip.id)) : undefined;
        knownTripIds.current = new Set(lists.own.map((trip) => trip.id));
        setTripLists(lists);
        if (added) setPicked(added.date);
      },
      (e) => setError('Planlar yüklenemedi: ' + e.message)
    );
  }, [uid]);

  // Kendi planları ve katıldıkları birlikte takvime işlenir.
  const trips = useMemo(() => [...tripLists.own, ...tripLists.joined], [tripLists]);

  // Plan sahipleri, katılanlar ve davetlilerin adları.
  const peopleKey = useMemo(
    () =>
      [
        ...new Set(
          [...trips, ...tripLists.invites].flatMap((t) => [t.userId, ...(t.memberIds ?? []), ...(t.invitedIds ?? [])])
        ),
      ]
        .filter((id) => id !== uid)
        .sort()
        .join(','),
    [trips, tripLists.invites, uid]
  );
  useEffect(() => {
    if (!peopleKey) return;
    fetchUsers(peopleKey.split(','))
      .then((users) => setNames(Object.fromEntries(users.map((u) => [u.id, u.displayName]))))
      .catch((e: Error) => console.log('Katılımcı adları alınamadı:', e.message));
  }, [peopleKey]);

  const nameOf = (id: string) => (id === uid ? 'Sen' : (names[id] ?? 'Gezgin'));

  useEffect(() => {
    if (!uid) return;
    fetchFollowList(uid, 'following')
      .then(setFollowing)
      .catch((e: Error) => console.log('Takip listesi alınamadı:', e.message));
  }, [uid]);

  // Check-in kayıtlarında koordinat yok; rota için mekanlardan alınır.
  useEffect(() => {
    fetchLocations()
      .then((locations) => {
        setCoordinatesById(
          new Map(locations.flatMap((l) => (l.coordinates ? [[l.id, l.coordinates] as const] : [])))
        );
      })
      .catch((e: Error) => setError('Mekan konumları yüklenemedi: ' + e.message));
  }, []);

  const days = useMemo(() => groupCheckInsByDay(checkIns), [checkIns]);
  // Gün seçilmediyse son check-in yapılan gün açılır.
  const selected = picked ?? [...days.keys()].at(-1) ?? dayKey(new Date());
  // Seçili gün ne olursa olsun yaklaşan planlar takvimin altında listelenir.
  const upcoming = useMemo(() => {
    const today = dayKey(new Date());
    return trips
      .filter((trip) => trip.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  }, [trips]);
  // Tarihi geçmiş planlar en yeniden eskiye; takvimde gün aramadan silinebilsin diye ayrı listelenir.
  const past = useMemo(() => {
    const today = dayKey(new Date());
    return trips
      .filter((trip) => trip.date < today)
      .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  }, [trips]);
  const pastOwn = past.filter((trip) => trip.userId === uid);
  const [pastOpen, setPastOpen] = useState(false);
  const dayCheckIns = useMemo(() => days.get(selected) ?? [], [days, selected]);
  const dayTrips = useMemo(() => trips.filter((trip) => trip.date === selected), [trips, selected]);
  const companionKey = `${selected}|${companionIds.join(',')}`;

  useEffect(() => {
    if (companionIds.length === 0) return;
    let cancelled = false;
    Promise.all(companionIds.map((id) => fetchDayCheckIns(id, selected)))
      .then((lists) => {
        if (cancelled) return;
        setCompanionData({
          key: companionKey,
          byId: Object.fromEntries(companionIds.map((id, i) => [id, lists[i]])),
        });
      })
      .catch((e: Error) => {
        if (!cancelled) setError('Kişilerin rotası yüklenemedi: ' + e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [companionIds, selected, companionKey]);

  const routes = useMemo(() => {
    const own: MapRoute = {
      id: uid ?? 'me',
      name: 'Sen',
      color: palette[0],
      stops: routeStops(dayCheckIns, coordinatesById),
    };
    const byId = companionData?.key === companionKey ? companionData.byId : {};
    const others = companionIds.map((id, index): MapRoute => {
      const list = [...(byId[id] ?? [])].reverse();
      return {
        id,
        name: following.find((f) => f.id === id)?.displayName ?? 'Gezgin',
        color: palette[index + 1],
        stops: routeStops(list, coordinatesById),
      };
    });
    return [own, ...others].filter((route) => route.stops.length > 0);
  }, [uid, palette, dayCheckIns, coordinatesById, companionData, companionKey, companionIds, following]);

  const routeKey = `${selected}|${routes.map((r) => `${r.id}:${r.stops.length}`).join(',')}`;

  const markedDates = useMemo(() => {
    const marks: Record<
      string,
      {
        dots: { key: string; color: string; selectedDotColor: string }[];
        selected?: boolean;
        selectedColor?: string;
      }
    > = {};
    const addDot = (key: string, dot: string, color: string) => {
      marks[key] ??= { dots: [] };
      if (!marks[key].dots.some((d) => d.key === dot)) {
        marks[key].dots.push({ key: dot, color, selectedDotColor: theme.onPrimary });
      }
    };
    for (const key of days.keys()) addDot(key, 'checkin', theme.highlight);
    for (const trip of trips) addDot(trip.date, 'plan', theme.primary);
    marks[selected] = {
      dots: marks[selected]?.dots ?? [],
      selected: true,
      selectedColor: theme.primary,
    };
    return marks;
  }, [days, trips, selected, theme]);

  function toggleCompanion(id: string) {
    setCompanionIds((prev) =>
      prev.includes(id)
        ? prev.filter((value) => value !== id)
        : prev.length < MAX_COMPANIONS
          ? [...prev, id]
          : prev
    );
  }

  async function respond(trip: WithId<PlannedTrip>, accept: boolean) {
    if (!uid || !profile) return;
    setResponding(trip.id);
    try {
      await respondToTripInvite(uid, profile.displayName, trip, accept);
      if (accept) setPicked(trip.date);
    } catch (e) {
      setError('Davet yanıtlanamadı: ' + (e as Error).message);
    } finally {
      setResponding(null);
    }
  }

  async function leave(trip: WithId<PlannedTrip>) {
    if (!uid) return;
    const ok = await confirmAction('Plandan ayrıl?', `"${trip.title}" planından ayrılacaksın.`, 'Ayrıl');
    if (!ok) return;
    leaveTrip(uid, trip.id).catch((e: Error) => setError('Plandan ayrılınamadı: ' + e.message));
  }

  async function removeTrip(trip: WithId<PlannedTrip>) {
    const ok = await confirmAction('Plan silinsin mi?', `"${trip.title}" planı silinecek.`, 'Sil');
    if (!ok) return;
    deletePlannedTrip(trip.id).catch((e: Error) => setError('Plan silinemedi: ' + e.message));
  }

  async function removePastTrips() {
    const ok = await confirmAction(
      'Geçmiş planlar silinsin mi?',
      `Tarihi geçmiş ${pastOwn.length} planın silinecek. Katıldığın başkalarının planları etkilenmez.`,
      'Tümünü Sil'
    );
    if (!ok) return;
    const results = await Promise.allSettled(pastOwn.map((trip) => deletePlannedTrip(trip.id)));
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed) setError(`${failed} plan silinemedi; tekrar dene.`);
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <BackButton />
          <ThemedText type="subtitle">Takvimim</ThemedText>

          <Card style={styles.calendarCard}>
            <ThemedCalendar
              current={selected}
              markingType="multi-dot"
              markedDates={markedDates}
              onDayPress={(day) => setPicked(day.dateString)}
            />
            <View style={styles.legend}>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: theme.highlight }]} />
                <ThemedText type="caption" themeColor="textSecondary">Check-in</ThemedText>
              </View>
              <View style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: theme.primary }]} />
                <ThemedText type="caption" themeColor="textSecondary">Plan</ThemedText>
              </View>
            </View>
          </Card>

          {tripLists.invites.length > 0 ? (
            <View style={styles.invites}>
              <ThemedText type="heading">Gezi Davetlerin ({tripLists.invites.length})</ThemedText>
              {tripLists.invites.map((trip) => (
                <Card key={trip.id} style={[styles.trip, { borderColor: theme.highlight }, styles.inviteCard]}>
                  <View style={styles.tripHead}>
                    <Ionicons name="mail-open-outline" size={18} color={theme.highlight} />
                    <ThemedText type="defaultSemiBold" style={styles.stopText}>{trip.title}</ThemedText>
                  </View>
                  <ThemedText type="small" themeColor="textSecondary">
                    {nameOf(trip.userId)} seni davet etti · {formatDay(trip.date)}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    {trip.locationNames.map((name, index) => `${index + 1}. ${name}`).join('  ·  ')}
                  </ThemedText>
                  {trip.note ? <ThemedText type="small">{trip.note}</ThemedText> : null}
                  <View style={styles.inviteActions}>
                    <Button
                      title="Katıl"
                      size="small"
                      disabled={responding === trip.id}
                      onPress={() => respond(trip, true)}
                    />
                    <Button
                      title="Reddet"
                      size="small"
                      variant="outline"
                      disabled={responding === trip.id}
                      onPress={() => respond(trip, false)}
                    />
                  </View>
                </Card>
              ))}
            </View>
          ) : null}

          <Button
            title="Gezi Planla"
            onPress={() => router.push({ pathname: '/plan-trip', params: { date: selected } })}
          />

          {upcoming.length > 0 ? (
            <View style={styles.upcoming}>
              <ThemedText type="heading">Yaklaşan Planların ({upcoming.length})</ThemedText>
              {upcoming.map((trip) => (
                <Pressable
                  key={trip.id}
                  onPress={() => setPicked(trip.date)}
                  accessibilityRole="button"
                  accessibilityLabel={`${trip.title}, ${formatDay(trip.date)}. O günü aç`}
                  style={({ pressed }) => [
                    styles.upcomingRow,
                    { backgroundColor: trip.date === selected ? theme.primarySoft : theme.backgroundElement },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Ionicons name="calendar-outline" size={16} color={theme.primary} />
                  <ThemedText type="smallBold" numberOfLines={1} style={styles.stopText}>
                    {trip.title}
                  </ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary">
                    {formatDay(trip.date)}
                  </ThemedText>
                </Pressable>
              ))}
            </View>
          ) : null}

          {past.length > 0 ? (
            <View style={styles.upcoming}>
              <Pressable
                onPress={() => setPastOpen((open) => !open)}
                accessibilityRole="button"
                accessibilityState={{ expanded: pastOpen }}
                style={styles.pastHead}
              >
                <ThemedText type="heading" style={styles.stopText}>
                  Geçmiş Planların ({past.length})
                </ThemedText>
                <Ionicons name={pastOpen ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textSecondary} />
              </Pressable>
              {pastOpen ? (
                <>
                  {past.map((trip) => {
                    const mine = trip.userId === uid;
                    return (
                      <View
                        key={trip.id}
                        style={[styles.upcomingRow, { backgroundColor: theme.backgroundElement }]}
                      >
                        <Pressable
                          onPress={() => setPicked(trip.date)}
                          accessibilityRole="button"
                          accessibilityLabel={`${trip.title}, ${formatDay(trip.date)}. O günü aç`}
                          style={({ pressed }) => [styles.pastInfo, pressed && { opacity: 0.7 }]}
                        >
                          <Ionicons name="time-outline" size={16} color={theme.textSecondary} />
                          <ThemedText type="smallBold" numberOfLines={1} style={styles.stopText}>
                            {trip.title}
                          </ThemedText>
                          <ThemedText type="caption" themeColor="textSecondary">
                            {formatDay(trip.date)}
                          </ThemedText>
                        </Pressable>
                        <Pressable
                          hitSlop={10}
                          accessibilityRole="button"
                          accessibilityLabel={mine ? `${trip.title} planını sil` : `${trip.title} planından ayrıl`}
                          onPress={() => (mine ? removeTrip(trip) : leave(trip))}
                        >
                          <Ionicons
                            name={mine ? 'trash-outline' : 'exit-outline'}
                            size={18}
                            color={mine ? theme.danger : theme.textSecondary}
                          />
                        </Pressable>
                      </View>
                    );
                  })}
                  {pastOwn.length > 1 ? (
                    <Button
                      title={`Geçmiş Planlarımın Tümünü Sil (${pastOwn.length})`}
                      variant="outline"
                      size="small"
                      onPress={removePastTrips}
                    />
                  ) : null}
                </>
              ) : null}
            </View>
          ) : null}

          <ThemedText type="heading">{formatDay(selected)}</ThemedText>

          {error ? <ThemedText style={{ color: theme.danger }}>{error}</ThemedText> : null}

          {dayTrips.map((trip) => {
            const mine = trip.userId === uid;
            const members = trip.memberIds ?? [];
            const pending = trip.invitedIds ?? [];
            return (
              <Pressable
                key={trip.id}
                onPress={() => router.push({ pathname: '/trip/[id]', params: { id: trip.id } })}
                accessibilityRole="button"
                accessibilityHint="Gezinin rotasını, sohbetini ve anketlerini açar"
                style={({ pressed }) => pressed && { opacity: 0.8 }}
              >
              <Card style={styles.trip}>
                <View style={styles.tripHead}>
                  <Ionicons name={members.length > 0 ? 'people-outline' : 'calendar-outline'} size={18} color={theme.primary} />
                  <ThemedText type="defaultSemiBold" style={styles.stopText}>{trip.title}</ThemedText>
                  <Pressable
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={mine ? `${trip.title} planını sil` : `${trip.title} planından ayrıl`}
                    onPress={() => (mine ? removeTrip(trip) : leave(trip))}
                  >
                    <Ionicons name={mine ? 'trash-outline' : 'exit-outline'} size={18} color={theme.textSecondary} />
                  </Pressable>
                </View>
                {!mine ? (
                  <ThemedText type="caption" themeColor="textSecondary">Planlayan: {nameOf(trip.userId)}</ThemedText>
                ) : null}
                <ThemedText type="small" themeColor="textSecondary">
                  {trip.locationNames.map((name, index) => `${index + 1}. ${name}`).join('  ·  ')}
                </ThemedText>
                {trip.note ? <ThemedText type="small">{trip.note}</ThemedText> : null}
                {members.length > 0 || pending.length > 0 ? (
                  <View style={styles.people}>
                    {[...(mine ? [] : [trip.userId]), ...members].map((id) => (
                      <View key={id} style={[styles.person, { backgroundColor: theme.primarySoft }]}>
                        <ThemedText type="caption" style={{ color: theme.primary }}>✓ {nameOf(id)}</ThemedText>
                      </View>
                    ))}
                    {pending.map((id) => (
                      <View key={id} style={[styles.person, { backgroundColor: theme.backgroundElement }]}>
                        <ThemedText type="caption" themeColor="textSecondary">… {nameOf(id)}</ThemedText>
                      </View>
                    ))}
                  </View>
                ) : null}
                <View style={styles.openRow}>
                  <Ionicons name="chatbubbles-outline" size={14} color={theme.primary} />
                  <ThemedText type="caption" style={{ color: theme.primary }}>
                    Rota, sohbet ve anketler
                  </ThemedText>
                </View>
              </Card>
              </Pressable>
            );
          })}

          {following.length > 0 ? (
            <View style={styles.companions}>
              <ThemedText type="caption" themeColor="textSecondary">
                Rotayı birlikte göster (en fazla {MAX_COMPANIONS} kişi)
              </ThemedText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {following.map((person) => (
                  <Chip
                    key={person.id}
                    label={person.displayName}
                    selected={companionIds.includes(person.id)}
                    onPress={() => toggleCompanion(person.id)}
                  />
                ))}
              </ScrollView>
            </View>
          ) : null}

          {routes.length > 0 ? <DayRoute key={routeKey} routes={routes} /> : null}

          {dayCheckIns.length > 0 ? (
            <View style={styles.stops}>
              {dayCheckIns.map((checkIn) => (
                <Card key={checkIn.id} style={styles.stop}>
                  <View style={[styles.pin, { backgroundColor: theme.primarySoft }]}>
                    <Ionicons name="location" size={16} color={theme.primary} />
                  </View>
                  <View style={styles.stopText}>
                    <ThemedText type="defaultSemiBold">{checkIn.locationName}</ThemedText>
                    <ThemedText type="caption" themeColor="textSecondary">
                      {checkIn.createdAt?.toDate?.().toLocaleTimeString('tr-TR', {
                        hour: '2-digit',
                        minute: '2-digit',
                      }) ?? '...'}
                    </ThemedText>
                  </View>
                </Card>
              ))}
            </View>
          ) : !error && dayTrips.length === 0 ? (
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              {loading ? 'Yükleniyor...' : 'Bu günde check-in veya plan yok.'}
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
  calendarCard: { padding: Spacing.two, gap: Spacing.two },
  map: { height: 260 },
  replay: { alignSelf: 'center' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.three },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  trip: { gap: Spacing.one },
  invites: { gap: Spacing.two },
  upcoming: { gap: Spacing.two },
  upcomingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: 14 },
  inviteCard: { borderWidth: 1 },
  inviteActions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  people: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one, marginTop: Spacing.one },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: Spacing.one },
  person: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  tripHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  companions: { gap: Spacing.two },
  chips: { gap: Spacing.two },
  stops: { gap: Spacing.two },
  stop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three },
  pin: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  stopText: { flex: 1 },
  pastHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  pastInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  empty: { textAlign: 'center', marginTop: Spacing.two },
});
