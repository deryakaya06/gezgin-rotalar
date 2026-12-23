import { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  LOCATION_CATEGORIES,
  personalizeWeights,
  recommendLocations,
  type Location,
  type WithId,
} from '@repo/shared';

import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';

import { LoadError } from '@/components/load-error';
import { LocationMap } from '@/components/location-map';
import { localPhoto, PlacePhoto } from '@/components/place-photo';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { FadeInItem, PressableScale } from '@/components/ui/motion';
import { TextField } from '@/components/ui/text-field';
import { ContentColumn, OnPhoto, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useDismissedPlaces } from '@/hooks/use-dismissed-places';
import { useRecommender } from '@/hooks/use-recommender';
import { useTheme } from '@/hooks/use-theme';
import { prefetchCultureEvents } from '@/services/events';
import {
  LOCATION_FILTERS,
  districtsOf,
  fetchLocations,
  filterLocations,
  type LocationFilter,
} from '@/services/locations';

export default function ExploreScreen() {
  // Geniş ekranda (web, tablet) mekanlar 2-3 sütunlu ızgarada; web'de yan menü genişliği düşülür.
  const { width } = useWindowDimensions();
  const available = width - (Platform.OS === 'web' && width >= 900 ? 258 : 0);
  const columns = available >= 1060 ? 3 : available >= 690 ? 2 : 1;
  const router = useRouter();
  const theme = useTheme();
  const [view, setView] = useState<'list' | 'map'>('list');
  const [filter, setFilter] = useState<LocationFilter>('Tümü');
  const [category, setCategory] = useState<string | null>(null);
  const [district, setDistrict] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [locations, setLocations] = useState<WithId<Location>[]>([]);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const { data: recommender } = useRecommender();
  const { dismissedIds } = useDismissedPlaces();

  // Cihazda eğitilen modelin ilk önerileri; ağırlıklar veriden öğrenilir ve "Bunu önerme"
  // seçimleriyle kişiselleşir. Gizlenen mekanlar gösterilmez.
  const picks = useMemo(() => {
    if (!recommender || !user) return [];
    const { weights } = personalizeWeights(recommender.model, user.uid, recommender.learned.model, dismissedIds);
    return recommendLocations(recommender.model, user.uid, {
      weights: weights ?? undefined,
      limit: 6 + dismissedIds.size,
    })
      .filter((rec) => !dismissedIds.has(rec.id))
      .slice(0, 6)
      .flatMap((rec) => {
        const location = recommender.locationsById.get(rec.id);
        return location ? [{ ...rec, location }] : [];
      });
  }, [recommender, user, dismissedIds]);

  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Tiyatro ve sergiler arkada çekilmeye başlar; banda dokunulunca hazır olur.
  useEffect(() => {
    prefetchCultureEvents();
  }, []);

  useEffect(() => {
    fetchLocations()
      .then((items) => {
        setLocations(items);
        setLoadFailed(false);
      })
      .catch((error) => {
        console.log('Mekanlar yüklenemedi:', error.message);
        setLoadFailed(true);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [attempt]);

  function retry() {
    setLoading(true);
    setLoadFailed(false);
    setAttempt((n) => n + 1);
  }

  // Kategori seçilince ilçe satırı yalnızca o kategoride mekanı olan ilçeleri gösterir;
  // seçili ilçede o kategoriden mekan yoksa ilçe seçimi yok sayılır.
  const categories = LOCATION_CATEGORIES.filter((c) => locations.some((l) => l.category === c));
  const districts = districtsOf(category ? locations.filter((l) => l.category === category) : locations);
  const activeDistrict = district && districts.includes(district) ? district : null;
  const visible = filterLocations(locations, { search, filter, district: activeDistrict, category });

  function openLocation(location: WithId<Location>) {
    router.push({ pathname: '/location/[id]', params: { id: location.id } });
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <ThemedText type="subtitle">İstanbul’u Keşfet</ThemedText>
        <View style={styles.viewToggle}>
          <Chip label="Liste" selected={view === 'list'} onPress={() => setView('list')} />
          <Chip label="Harita" selected={view === 'map'} onPress={() => setView('map')} />
        </View>
      </View>

      <TextField
        placeholder="Mekan, ilçe veya kategori ara..."
        value={search}
        onChangeText={setSearch}
        returnKeyType="search"
        clearButtonMode="while-editing"
      />

      {view === 'list' && picks.length > 0 && !search ? (
        <View style={styles.picks}>
          <View style={styles.picksHead}>
            <ThemedText type="heading">Sana Özel</ThemedText>
            <Pressable onPress={() => router.push('/recommendations')} hitSlop={8} accessibilityRole="button">
              <ThemedText type="smallBold" style={{ color: theme.primary }}>
                Tümü ve seçenekler
              </ThemedText>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.picksRow}>
            {picks.map(({ id, location, reasons, score }) => (
              <PressableScale
                key={id}
                style={[styles.pick, { backgroundColor: theme.surface, shadowColor: theme.shadow }]}
                onPress={() => openLocation(location)}
                accessibilityRole="button"
                accessibilityLabel={`${location.name}. ${reasons[0]}`}
              >
                <View style={[styles.pickCover, { backgroundColor: theme.backgroundElement }]}>
                  {location.coverPhotoUrl || localPhoto(location.name) ? (
                    <PlacePhoto name={location.name} url={location.coverPhotoUrl} style={StyleSheet.absoluteFill} />
                  ) : (
                    <ThemedText style={styles.coverEmoji}>{categoryEmoji(location.category)}</ThemedText>
                  )}
                  <View style={styles.pickScore}>
                    <ThemedText type="caption" style={styles.badgeText}>
                      %{Math.round(score * 100)}
                    </ThemedText>
                  </View>
                </View>
                <View style={styles.pickText}>
                  <ThemedText type="smallBold" numberOfLines={1}>
                    {location.name}
                  </ThemedText>
                  <ThemedText type="caption" themeColor="textSecondary" numberOfLines={2}>
                    {reasons[0]}
                  </ThemedText>
                </View>
              </PressableScale>
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.chipRow}>
        {LOCATION_FILTERS.map((f) => (
          <Chip key={f} label={f} selected={f === filter} onPress={() => setFilter(f)} />
        ))}
      </View>

      {categories.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.districtRow}>
          <Chip label="Tüm Kategoriler" selected={category === null} onPress={() => setCategory(null)} />
          {categories.map((c) => (
            <Chip
              key={c}
              label={c}
              selected={category === c}
              onPress={() => setCategory(category === c ? null : c)}
            />
          ))}
        </ScrollView>
      )}

      {districts.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.districtRow}
        >
          <Chip label="Tüm İlçeler" selected={activeDistrict === null} onPress={() => setDistrict(null)} />
          {districts.map((d) => (
            <Chip
              key={d}
              label={d}
              selected={activeDistrict === d}
              onPress={() => setDistrict(activeDistrict === d ? null : d)}
            />
          ))}
        </ScrollView>
      )}

      {view === 'list' ? (
      <>
      <View style={styles.tiles}>
        {(
          [
            {
              href: '/surprise',
              icon: 'sparkles',
              title: 'Sürpriz Rota',
              body: 'Zevkine ve havaya göre bugünün rotası',
              tint: theme.highlight,
              background: theme.highlightSoft,
            },
            {
              href: '/scan',
              icon: 'qr-code-outline',
              title: 'QR ile check-in',
              body: 'Mekanın kodunu okut, tek dokunuş',
              tint: theme.primary,
              background: theme.primarySoft,
            },
          ] as const
        ).map((tile) => (
          <Pressable
            key={tile.href}
            onPress={() => router.push(tile.href)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.tile,
              { backgroundColor: tile.background },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name={tile.icon} size={22} color={tile.tint} />
            <ThemedText type="smallBold">{tile.title}</ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">
              {tile.body}
            </ThemedText>
          </Pressable>
        ))}
      </View>

      <Pressable
        onPress={() => router.push('/events')}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.eventsBanner,
          { backgroundColor: theme.highlightSoft },
          pressed && { opacity: 0.8 },
        ]}
      >
        <Ionicons name="ticket-outline" size={22} color={theme.highlight} />
        <View style={styles.eventsText}>
          <ThemedText type="smallBold">Tiyatro ve Sergiler</ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            İstanbul&apos;da bugün ve önümüzdeki günlerde sahnede ve sergide olanlar
          </ThemedText>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
      </Pressable>

      <Button
        title="Mekan Öner ve Oyla"
        variant="outline"
        size="small"
        onPress={() => router.push('/suggestions')}
      />
      </>
      ) : null}

      <ThemedText type="caption" themeColor="textSecondary">
        {loading ? 'Yükleniyor...' : `${visible.length} mekan`}
      </ThemedText>
    </View>
  );

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={[styles.safeArea, styles.wide]}>
        {view === 'map' ? (
          <View style={styles.mapContainer}>
            {header}
            <LocationMap locations={visible} onSelect={openLocation} style={styles.map} />
          </View>
        ) : (
          <FlatList
            key={columns}
            numColumns={columns}
            columnWrapperStyle={columns > 1 ? styles.columns : undefined}
            data={visible}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={header}
            renderItem={({ item, index }) => (
              <View style={{ width: columns === 3 ? '32%' : columns === 2 ? '49%' : '100%' }}>
              <FadeInItem index={index}>
                <PressableScale
                  style={styles.card}
                  onPress={() => openLocation(item)}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}, ${[item.category, item.district].filter(Boolean).join(', ')}`}
                >
                  <View style={[styles.cover, { backgroundColor: theme.backgroundElement }]}>
                    {item.coverPhotoUrl || localPhoto(item.name) ? (
                      <PlacePhoto name={item.name} url={item.coverPhotoUrl} style={StyleSheet.absoluteFill} />
                    ) : (
                      <ThemedText style={styles.coverEmoji}>{categoryEmoji(item.category)}</ThemedText>
                    )}
                    {item.isSponsored ? (
                      <View style={styles.badge}>
                        <ThemedText type="caption" style={styles.badgeText}>
                          SPONSORLU
                        </ThemedText>
                      </View>
                    ) : null}
                    {/* Alttan koyulaşan geçiş: ad ve bilgiler fotoğrafın üstünde okunur. */}
                    <LinearGradient colors={['transparent', OnPhoto.scrim]} style={styles.shade}>
                      <View style={styles.shadeText}>
                        <ThemedText type="heading" style={styles.onPhoto} numberOfLines={1}>
                          {item.name}
                        </ThemedText>
                        <ThemedText type="caption" style={styles.onPhotoSoft} numberOfLines={1}>
                          {[item.category, item.district, item.isFree ? 'Ücretsiz giriş' : null]
                            .filter(Boolean)
                            .join(' · ')}
                        </ThemedText>
                      </View>
                      {item.rating ? (
                        <ThemedText type="smallBold" style={styles.rating}>
                          ★ {item.rating.toFixed(1)}
                        </ThemedText>
                      ) : null}
                    </LinearGradient>
                  </View>
                </PressableScale>
              </FadeInItem>
              </View>
            )}
            ListEmptyComponent={
              loading ? undefined : loadFailed ? (
                <LoadError what="Mekanlar" onRetry={retry} />
              ) : (
                <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                  Bu filtrelere uyan mekan bulunamadı.
                </ThemedText>
              )
            }
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

const CATEGORY_EMOJI: Record<string, string> = {
  Tarihi: '🏛️',
  Müze: '🖼️',
  Park: '🌳',
  Manzara: '🌅',
  Çarşı: '🛍️',
  Sokak: '🚶',
  Ada: '⛴️',
  Kafe: '☕',
  Restoran: '🍽️',
};

function categoryEmoji(category?: string) {
  return (category && CATEGORY_EMOJI[category]) ?? '📍';
}

const styles = StyleSheet.create({
  eventsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.medium,
  },
  eventsText: { flex: 1 },
  tiles: { flexDirection: 'row', gap: Spacing.three },
  tile: { flex: 1, gap: Spacing.one, padding: Spacing.three, borderRadius: Radius.medium },
  container: { flex: 1 },
  safeArea: { ...ContentColumn, flex: 1, paddingHorizontal: Spacing.four, paddingTop: Spacing.four },
  header: { gap: Spacing.three, marginBottom: Spacing.three },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  columns: { justifyContent: 'space-between' },
  wide: { maxWidth: 1140 },
  viewToggle: { flexDirection: 'row', gap: Spacing.two },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  districtRow: { gap: Spacing.two, paddingRight: Spacing.four },
  mapContainer: { flex: 1, paddingBottom: Spacing.three },
  map: { flex: 1, minHeight: 320 },
  list: { gap: Spacing.three, paddingBottom: Spacing.four },
  card: { borderRadius: Radius.large, overflow: 'hidden' },
  cover: { aspectRatio: 4 / 3, alignItems: 'center', justifyContent: 'center' },
  coverEmoji: { fontSize: 40, lineHeight: 48 },
  badge: {
    position: 'absolute',
    top: Spacing.three,
    left: Spacing.three,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    backgroundColor: OnPhoto.badge,
  },
  badgeText: { color: OnPhoto.badgeText, fontWeight: 700, letterSpacing: 1.2, fontSize: 10 },
  shade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.five,
    paddingBottom: Spacing.three,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
  },
  shadeText: { flex: 1, gap: 2 },
  onPhoto: { color: OnPhoto.text },
  onPhotoSoft: { color: OnPhoto.textSoft, letterSpacing: 0.3 },
  rating: { color: OnPhoto.rating },
  emptyText: { textAlign: 'center', marginTop: Spacing.four },
  picks: { gap: Spacing.two },
  picksHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  picksRow: { gap: Spacing.three, paddingVertical: Spacing.two, paddingRight: Spacing.four },
  pick: {
    width: 170,
    borderRadius: Radius.large,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 2,
  },
  pickCover: { height: 100, alignItems: 'center', justifyContent: 'center' },
  pickScore: {
    position: 'absolute',
    top: Spacing.two,
    right: Spacing.two,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.pill,
    backgroundColor: OnPhoto.badge,
  },
  pickText: { padding: Spacing.two, gap: 2, minHeight: 64 },
});
