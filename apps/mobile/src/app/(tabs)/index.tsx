import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useRouter } from 'expo-router';
import { collection, onSnapshot } from 'firebase/firestore';
import { COLLECTIONS, LOCATION_CATEGORIES, type UserProfile, type WithId } from '@repo/shared';

import { Brand, ThemeSwitch } from '@/components/brand';
import { CheckInCard } from '@/components/check-in-card';
import { NotificationBell } from '@/components/notification-bell';
import { SuggestedTravelers } from '@/components/suggested-travelers';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Planner, TravelHome } from '@/components/travel-home';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { FadeInItem } from '@/components/ui/motion';
import { ContentColumn, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { db } from '@/firebase';
import { useBlockedUsers } from '@/hooks/use-blocked-users';
import { useRecommender } from '@/hooks/use-recommender';
import { useTheme } from '@/hooks/use-theme';
import { fetchFeed, type FeedItem, type FeedMode } from '@/services/feed';
import { OfflineError, withOfflineFallback } from '@/services/offline-cache';
import { fetchUsers } from '@/services/users';
import {
  DEFAULT_FEED_OPTIONS,
  FEED_RANGES,
  FEED_SORTS,
  activeOptionCount,
  applyFeedOptions,
  loadFeedOptions,
  rangeStart,
  saveFeedOptions,
  type FeedOptions,
  type FeedRange,
  type FeedSort,
} from '@/utils/feed-options';

const FEED_SIZE = 30;
/** İstemci tarafı filtre/sıralama varken daha geniş bir pencere çekilir. */
const FILTERED_FEED_SIZE = 60;

export default function HomeScreen() {
  const [mode, setMode] = useState<FeedMode>('kesfet');
  const [followingIds, setFollowingIds] = useState<string[] | null>(null);
  const [following, setFollowing] = useState<WithId<UserProfile>[]>([]);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [options, setOptions] = useState<FeedOptions | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [error, setError] = useState('');
  /** Akış çevrimdışı önbellekten geldiyse kaydedildiği an. */
  const [offlineSince, setOfflineSince] = useState<number | null>(null);

  const router = useRouter();
  const theme = useTheme();
  const { user, profile } = useAuth();
  // Web'de geniş ekranda yan menü var; daha da genişse akışın yanında takvim (Planner) durur.
  const { width } = useWindowDimensions();
  const sidebar = Platform.OS === 'web' && width >= 900;
  const planner = width >= (sidebar ? 1180 : 950);
  const uid = user?.uid;
  const { ids: blockedList, blockedIds } = useBlockedUsers();
  const { data: recommender } = useRecommender();

  useEffect(() => {
    loadFeedOptions().then(setOptions);
  }, []);

  function updateOptions(patch: Partial<FeedOptions>) {
    setOptions((prev) => {
      const next = { ...(prev ?? DEFAULT_FEED_OPTIONS), ...patch };
      saveFeedOptions(next);
      return next;
    });
  }

  // Sunucu sorgusunu etkileyen her şey tek anahtarda: sekme, takip listesi, kişi ve zaman aralığı.
  // Takip listesi henüz gelmediyse (null) anahtar ayrıdır; geldiğinde değişir ve yükleme yeniden çalışır.
  // Filtredeki kişi takipten çıkarıldıysa filtre kendiliğinden kalkar (çipi de artık görünmez).
  const chosenPerson = options?.personId ?? null;
  const personId =
    mode === 'takip' && chosenPerson && (followingIds === null || followingIds.includes(chosenPerson))
      ? chosenPerson
      : null;
  const queryUserIds = personId ? [personId] : (followingIds ?? []);
  const followingKey =
    mode === 'takip' ? (followingIds === null ? '__bekleniyor__' : queryUserIds.join(',')) : 'kesfet';
  const range = options?.range ?? 'all';
  const filtered = options ? activeOptionCount(options) > 0 : false;
  const optionsReady = options !== null;

  // Yalnızca en son başlatılan yükleme sonucunu yazar; ör. yenileme sürerken sekme
  // değişirse geç gelen eski sekmenin sonucu yeni listenin üzerine yazılmaz.
  const latestLoad = useRef<{ cancelled: boolean } | null>(null);

  const load = useCallback(
    (signal: { cancelled: boolean }, pull = false) => {
      if (!uid || !optionsReady) return;
      // Keşfet takip listesine ihtiyaç duymaz; Takip Edilenler liste gelene kadar bekler.
      if (mode === 'takip' && followingIds === null) return;
      if (latestLoad.current) latestLoad.current.cancelled = true;
      latestLoad.current = signal;
      if (pull) setRefreshing(true);
      const cacheKey = `feed:${uid}:${mode}:${queryUserIds.join(',')}:${range}:${filtered ? 'f' : ''}`;
      withOfflineFallback(cacheKey, () =>
        fetchFeed(uid, mode, queryUserIds, {
          size: filtered ? FILTERED_FEED_SIZE : FEED_SIZE,
          since: rangeStart(range),
        })
      )
        .then((result) => {
          if (signal.cancelled) return;
          setItems(result.data);
          setOfflineSince(result.fromCache ? result.savedAt : null);
          setError('');
        })
        .catch((e: Error) => {
          console.log('Akış yüklenemedi:', e.message);
          if (signal.cancelled) return;
          setError(
            e instanceof OfflineError ? 'İnternet bağlantısı yok ve kayıtlı bir akış bulunamadı.' : e.message
          );
        })
        .finally(() => {
          if (signal.cancelled) return;
          setLoading(false);
          setRefreshing(false);
        });
    },
    // followingKey, takip listesinin içeriği değiştiğinde yeniden yüklemek için.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [uid, mode, followingKey, range, filtered, optionsReady]
  );

  // Sekmeye her dönüldüğünde (ör. check-in yaptıktan sonra) akış yenilenir.
  useFocusEffect(
    useCallback(() => {
      const signal = { cancelled: false };
      load(signal);
      return () => {
        signal.cancelled = true;
      };
    }, [load])
  );

  function selectMode(next: FeedMode) {
    if (next === mode) return;
    setItems([]);
    setLoading(true);
    setMode(next);
  }

  // Başka ekranda takip edilen/bırakılan kullanıcılar "Takip Edilenler" sekmesine hemen yansısın.
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      collection(db, COLLECTIONS.users, uid, 'following'),
      (snapshot) => setFollowingIds(snapshot.docs.map((d) => d.id)),
      (e) => {
        console.log('Takip listesi alınamadı:', e.message);
        setFollowingIds([]);
      }
    );
  }, [uid]);

  // Kişi filtresi için takip edilenlerin adları.
  const followingKeyForNames = followingIds?.join(',') ?? '';
  useEffect(() => {
    if (!followingKeyForNames) return;
    fetchUsers(followingKeyForNames.split(','))
      .then((users) => setFollowing(users.sort((a, b) => a.displayName.localeCompare(b.displayName, 'tr'))))
      .catch((e: Error) => console.log('Takip edilenler yüklenemedi:', e.message));
  }, [followingKeyForNames]);

  const visible = useMemo(
    () =>
      applyFeedOptions(
        items.filter((item) => !blockedIds.has(item.userId)),
        options ?? DEFAULT_FEED_OPTIONS,
        {
          locationsById: recommender?.locationsById ?? new Map(),
          model: recommender?.model ?? null,
          userId: uid,
        }
      ),
    [items, blockedIds, options, recommender, uid]
  );

  const suggestionExclude = useMemo(
    () => new Set([...(followingIds ?? []), ...blockedList]),
    [followingIds, blockedList]
  );

  const optionCount = options ? activeOptionCount(options) : 0;
  // Takip listesi boşaldıysa eski adlar gösterilmez.
  const followedPeople = followingKeyForNames ? following : [];
  const personName = followedPeople.find((f) => f.id === personId)?.displayName;

  const optionsPanel = options ? (
    <Card style={styles.optionsCard}>
      <OptionRow label="Sıralama">
        {(Object.keys(FEED_SORTS) as FeedSort[]).map((key) => (
          <Chip key={key} label={FEED_SORTS[key]} selected={options.sort === key} onPress={() => updateOptions({ sort: key })} />
        ))}
      </OptionRow>
      {options.sort === 'forYou' ? (
        <ThemedText type="caption" themeColor="textSecondary">
          Sana Göre: cihazında eğitilen öneri modeli; zevkine uyan mekanları, sana benzeyen gezginleri,
          beğeni/yorumları ve tazeliği birlikte puanlar.
        </ThemedText>
      ) : null}
      <OptionRow label="Zaman">
        {(Object.keys(FEED_RANGES) as FeedRange[]).map((key) => (
          <Chip key={key} label={FEED_RANGES[key]} selected={options.range === key} onPress={() => updateOptions({ range: key })} />
        ))}
      </OptionRow>
      <OptionRow label="Kategori">
        <Chip label="Tümü" selected={options.category === null} onPress={() => updateOptions({ category: null })} />
        {LOCATION_CATEGORIES.map((category) => (
          <Chip
            key={category}
            label={category}
            selected={options.category === category}
            onPress={() => updateOptions({ category: options.category === category ? null : category })}
          />
        ))}
      </OptionRow>
      {mode === 'takip' && followedPeople.length > 0 ? (
        <OptionRow label="Kişi">
          <Chip label="Herkes" selected={options.personId === null} onPress={() => updateOptions({ personId: null })} />
          {followedPeople.map((person) => (
            <Chip
              key={person.id}
              label={person.displayName}
              selected={options.personId === person.id}
              onPress={() => updateOptions({ personId: options.personId === person.id ? null : person.id })}
            />
          ))}
        </OptionRow>
      ) : null}
      <View style={styles.optionFooter}>
        <Chip
          label="Yalnızca fotoğraflı"
          selected={options.photoOnly}
          onPress={() => updateOptions({ photoOnly: !options.photoOnly })}
        />
        {optionCount > 0 ? (
          <Pressable onPress={() => updateOptions(DEFAULT_FEED_OPTIONS)} hitSlop={8} accessibilityRole="button">
            <ThemedText type="smallBold" style={{ color: theme.highlight }}>
              Sıfırla
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
    </Card>
  ) : null;

  const summary = options
    ? [
        FEED_SORTS[options.sort],
        options.range !== 'all' ? FEED_RANGES[options.range] : null,
        options.category,
        mode === 'takip' ? personName : null,
        options.photoOnly ? 'Fotoğraflı' : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView
        style={[
          styles.safeArea,
          styles.homeRow,
          { maxWidth: planner ? 1180 : 790, paddingHorizontal: width < 520 ? 15 : Spacing.four },
        ]}
      >
        <FlatList
          style={[styles.feedColumn, planner && styles.feedBesidePlanner]}
          data={visible}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load({ cancelled: false }, true)}
              tintColor={theme.primary}
              colors={[theme.primary]}
            />
          }
          ListHeaderComponent={
            <>
              <View style={styles.headerRow}>
                <View style={styles.headerText}>
                  {sidebar ? (
                    <ThemedText type="subtitle" numberOfLines={1}>
                      Merhaba, {profile?.displayName || 'Gezgin'}
                    </ThemedText>
                  ) : (
                    <Brand />
                  )}
                </View>
                {sidebar ? null : <ThemeSwitch />}
                <NotificationBell />
                <Pressable
                  onPress={() => router.push('/search')}
                  accessibilityRole="button"
                  accessibilityLabel="Gezgin ara"
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.roundButton,
                    { backgroundColor: theme.backgroundElement },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="search" size={20} color={theme.text} />
                </Pressable>
              </View>

              <TravelHome />


              <View style={styles.tabRow}>
                <Chip label="Keşfet" selected={mode === 'kesfet'} onPress={() => selectMode('kesfet')} />
                <Chip label="Takip Edilenler" selected={mode === 'takip'} onPress={() => selectMode('takip')} />
                <View style={styles.spacer} />
                <Pressable
                  onPress={() => setOptionsOpen((open) => !open)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: optionsOpen }}
                  accessibilityLabel={`Akış seçenekleri${optionCount ? `, ${optionCount} etkin` : ''}`}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.roundButton,
                    { backgroundColor: optionsOpen ? theme.primary : theme.backgroundElement },
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons name="options-outline" size={20} color={optionsOpen ? theme.onPrimary : theme.text} />
                  {optionCount > 0 ? (
                    <View style={[styles.badge, { backgroundColor: theme.highlight }]}>
                      <ThemedText type="caption" style={[styles.badgeText, { color: theme.onPrimary }]}>
                        {optionCount}
                      </ThemedText>
                    </View>
                  ) : null}
                </Pressable>
              </View>

              {offlineSince ? (
                <ThemedText type="caption" themeColor="textSecondary" style={styles.summary}>
                  Çevrimdışı: {new Date(offlineSince).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}{' '}
                  tarihli kayıtlı akış gösteriliyor.
                </ThemedText>
              ) : null}

              {optionsOpen ? optionsPanel : optionCount > 0 ? (
                <ThemedText type="caption" themeColor="textSecondary" style={styles.summary}>
                  {summary}
                </ThemedText>
              ) : null}

              {mode === 'takip' && recommender && uid && followingIds !== null ? (
                <SuggestedTravelers model={recommender.model} userId={uid} exclude={suggestionExclude} />
              ) : null}
            </>
          }
          renderItem={({ item, index }) => (
            <FadeInItem index={index}>
              <CheckInCard
                item={item}
                onDeleted={() => setItems((prev) => prev.filter((i) => i.id !== item.id))}
                footer={
                  options?.sort === 'forYou' && 'relevance' in item && item.relevance !== undefined ? (
                    <ThemedText type="caption" themeColor="textSecondary">
                      Sana uygunluk: %{Math.round(item.relevance * 100)}
                    </ThemedText>
                  ) : null
                }
              />
            </FadeInItem>
          )}
          ListEmptyComponent={
            <ThemedText themeColor="textSecondary" style={styles.emptyText}>
              {error
                ? `Akış yüklenemedi: ${error}\nAşağı çekerek tekrar deneyebilirsin.`
                : loading
                  ? 'Yükleniyor...'
                  : optionCount > 0 && items.length > 0
                    ? 'Seçtiğin filtrelere uyan paylaşım yok.'
                    : mode === 'takip'
                      ? followingIds?.length
                        ? 'Takip ettiğin kişiler bu aralıkta check-in yapmamış.'
                        : 'Henüz kimseyi takip etmiyorsun. Yukarıdaki önerilerden ya da lider tablosundan birilerini takip edebilirsin.'
                      : "Henüz kimse check-in yapmamış. İlk check-in'i sen yap!"}
            </ThemedText>
          }
        />
        {planner ? <Planner /> : null}
      </SafeAreaView>
    </ThemedView>
  );
}

function OptionRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.optionRow}>
      <ThemedText type="caption" themeColor="textSecondary" style={styles.optionLabel}>
        {label.toLocaleUpperCase('tr')}
      </ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: {
    ...ContentColumn,
    flex: 1,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    marginBottom: Spacing.three,
  },
  headerText: { flex: 1 },
  roundButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: 700 },
  pressed: { opacity: 0.7 },
  homeRow: { flexDirection: 'row' },
  feedColumn: { flex: 1, minWidth: 0 },
  feedBesidePlanner: { marginRight: 18 },
  tabRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginBottom: Spacing.three },
  spacer: { flex: 1 },
  summary: { marginBottom: Spacing.three },
  optionsCard: { gap: Spacing.three, marginBottom: Spacing.three },
  optionRow: { gap: Spacing.one },
  optionLabel: { letterSpacing: 1 },
  chips: { gap: Spacing.two, paddingRight: Spacing.two },
  optionFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  list: { gap: Spacing.three, paddingBottom: Spacing.four },
  emptyText: { textAlign: 'center', marginTop: Spacing.four },
});
