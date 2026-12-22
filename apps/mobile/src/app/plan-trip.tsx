import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  MAX_TRIP_INVITES,
  MAX_TRIP_STOPS,
  optimizeRoute,
  WALKING_DETOUR,
  type Location,
  type UserProfile,
  type WithId,
} from '@repo/shared';

import { PlacePhoto } from '@/components/place-photo';
import { ThemedCalendar } from '@/components/themed-calendar';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TripRoute } from '@/components/trip-route';
import { PlanEventsCard, eventNoteLine } from '@/components/plan-events-card';
import { TripWeatherCard, type WeatherRegion } from '@/components/weather-card';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { TextField } from '@/components/ui/text-field';
import { ContentColumn, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useScrollToInput } from '@/hooks/use-scroll-to-input';
import { useTheme } from '@/hooks/use-theme';
import { fetchLocations, filterLocations } from '@/services/locations';
import { createPlannedTrip } from '@/services/trips';
import { fetchFollowList } from '@/services/users';
import { dayKey } from '@/utils/route';

const VISIBLE_RESULTS = 12;
/** Mekanların bulunduğu il; durak yokken MGM'nin bu il için genel hava durumu gösterilir. */
const CITY = 'İstanbul';
const CITY_REGION: WeatherRegion = {
  key: 'il',
  label: `${CITY} geneli`,
  detail: `${CITY} geneli · durak ekleyince o bölgenin hava durumu gösterilir`,
  target: { city: CITY },
};

/**
 * Durakların ilçeleri (ilk görünme sırasıyla); her ilçe, o ilçedeki ilk durağın
 * koordinatına en yakın istasyondan gösterilir. Sonda il geneli de seçilebilir.
 */
function weatherRegions(stops: WithId<Location>[]): WeatherRegion[] {
  const groups = new Map<string, WithId<Location>[]>();
  for (const stop of stops) {
    if (!stop.coordinates) continue;
    const name = stop.district || stop.name;
    groups.set(name, [...(groups.get(name) ?? []), stop]);
  }
  if (groups.size === 0) return [CITY_REGION];
  const regions = [...groups].map(([name, group]) => ({
    key: `ilce:${name}`,
    label: name,
    detail: `${name} · ${group.map((s) => s.name).join(', ')}`,
    target: group[0].coordinates!,
  }));
  return [...regions, { ...CITY_REGION, detail: `${CITY} geneli` }];
}

/** /plan-trip?date=2026-12-05 — ileri tarihli gezi planı formu. */
export default function PlanTripScreen() {
  const { user, profile } = useAuth();
  const theme = useTheme();
  const { scrollRef, inputProps } = useScrollToInput();
  const router = useRouter();
  // stops: Sürpriz Rota'dan gelen durak id'leri (virgülle), sırasıyla seçili gelir.
  const params = useLocalSearchParams<{ date?: string; stops?: string }>();
  const [today] = useState(() => dayKey(new Date()));
  const [date, setDate] = useState(params.date && params.date >= today ? params.date : today);
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [locations, setLocations] = useState<WithId<Location>[]>([]);
  const [selected, setSelected] = useState<WithId<Location>[]>([]);
  const [following, setFollowing] = useState<WithId<UserProfile>[]>([]);
  const [invitedIds, setInvitedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [keepFirst, setKeepFirst] = useState(false);
  const [optimizeNote, setOptimizeNote] = useState('');

  const initialStops = params.stops;
  useEffect(() => {
    fetchLocations()
      .then((list) => {
        setLocations(list);
        if (initialStops) {
          const byId = new Map(list.map((l) => [l.id, l]));
          const picked = initialStops.split(',').flatMap((id) => byId.get(id) ?? []);
          if (picked.length) {
            setSelected(picked.slice(0, MAX_TRIP_STOPS));
            setTitle((prev) => prev || 'Sürpriz Rota');
          }
        }
      })
      .catch((e: Error) => setError('Mekanlar yüklenemedi: ' + e.message));
  }, [initialStops]);

  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    fetchFollowList(uid, 'following')
      .then(setFollowing)
      .catch((e: Error) => console.log('Takip listesi alınamadı:', e.message));
  }, [uid]);

  function toggleInvite(id: string) {
    setInvitedIds((prev) =>
      prev.includes(id)
        ? prev.filter((value) => value !== id)
        : prev.length < MAX_TRIP_INVITES
          ? [...prev, id]
          : prev
    );
  }

  // Koordinatı olan duraklar rotaya girer; olmayanlar sırada kalır ama haritaya ve sıralamaya katılmaz.
  const routed = selected.filter((l) => l.coordinates);
  const regions = useMemo(() => weatherRegions(selected), [selected]);
  const stopDistricts = useMemo(
    () => [...new Set(selected.flatMap((l) => (l.district ? [l.district] : [])))],
    [selected]
  );

  function changeStops(update: (prev: WithId<Location>[]) => WithId<Location>[]) {
    setOptimizeNote('');
    setSelected(update);
  }

  function move(index: number, delta: number) {
    changeStops((prev) => {
      const next = [...prev];
      const target = index + delta;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function optimize() {
    const withCoordinates = selected.filter((l) => l.coordinates);
    const without = selected.filter((l) => !l.coordinates);
    const result = optimizeRoute(
      withCoordinates.map((l) => l.coordinates!),
      { keepFirst: keepFirst && !!selected[0]?.coordinates }
    );
    setSelected([...result.order.map((i) => withCoordinates[i]), ...without]);
    const saved = result.originalKm - result.optimizedKm;
    // Haritadaki özetle aynı ölçek: kuş uçuşu mesafe yürüme katsayısıyla çarpılır.
    const km = (value: number) => (value * WALKING_DETOUR).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
    setOptimizeNote(
      saved < 0.05
        ? 'Rota zaten en kısa sırada.'
        : `${km(result.originalKm)} km → ${km(result.optimizedKm)} km (%${Math.round((saved / result.originalKm) * 100)} kısa). ` +
          (result.method === 'kesin'
            ? `Held-Karp ile bulunan en kısa sıra; sezgisel yöntem (en yakın komşu + 2-opt) ${km(result.heuristicKm)} km bulurdu.`
            : 'En yakın komşu + 2-opt ile bulundu.') +
          (without.length ? ` Konumu olmayan ${without.length} durak sona alındı.` : '')
    );
  }

  const results = useMemo(
    () =>
      filterLocations(locations, { search, filter: 'Tümü', district: null })
        .filter((l) => !selected.some((s) => s.id === l.id))
        .slice(0, VISIBLE_RESULTS),
    [locations, search, selected]
  );

  async function save() {
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) return setError('Plana en az 2 harfli bir ad ver.');
    if (selected.length === 0) return setError('En az bir mekan ekle.');
    if (!user || !profile) return;
    setSaving(true);
    setError('');
    try {
      await createPlannedTrip(
        user.uid,
        profile.displayName,
        {
          title: cleanTitle,
          date,
          locationIds: selected.map((l) => l.id),
          locationNames: selected.map((l) => l.name),
          note: note.trim(),
        },
        invitedIds
      );
      // Takvime planın günüyle dönülür; takvim o günü açar ve plan hemen görünür.
      router.dismissTo({ pathname: '/calendar', params: { date } });
    } catch (e) {
      setError('Plan kaydedilemedi: ' + (e as Error).message);
      setSaving(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        {/* iOS'ta klavye boşluğunu ScrollView kendisi ayarlar; ikisi birlikte çakışır. */}
        <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'android' ? 'padding' : undefined}>
        <ScrollView ref={scrollRef} automaticallyAdjustKeyboardInsets contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <BackButton />
          <ThemedText type="subtitle">Gezi Planla</ThemedText>

          <TextField placeholder="Plan adı (ör. Boğaz turu)" value={title} onChangeText={setTitle} maxLength={80} />

          <Card style={styles.calendarCard}>
            <ThemedCalendar
              current={date}
              minDate={today}
              markedDates={{ [date]: { selected: true, selectedColor: theme.primary } }}
              onDayPress={(day) => setDate(day.dateString)}
            />
          </Card>

          <TripWeatherCard
            regions={regions}
            date={date}
            today={today}
            onSelectDate={setDate}
          />

          <PlanEventsCard
            date={date}
            districts={stopDistricts}
            onAddToNote={(event) =>
              setNote((prev) => {
                const line = eventNoteLine(event);
                if (prev.includes(line)) return prev;
                return (prev ? `${prev}\n${line}` : line).slice(0, 500);
              })
            }
          />

          <ThemedText type="defaultSemiBold">
            Duraklar ({selected.length}/{MAX_TRIP_STOPS})
          </ThemedText>
          {selected.map((location, index) => (
            <Card key={location.id} style={styles.row}>
              <ThemedText type="smallBold" style={{ color: theme.primary }}>
                {index + 1}
              </ThemedText>
              <PlacePhoto name={location.name} url={location.coverPhotoUrl} />
              <ThemedText style={styles.rowText}>{location.name}</ThemedText>
              {index > 0 ? (
                <Pressable
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`${location.name} durağını yukarı taşı`}
                  onPress={() => move(index, -1)}
                >
                  <Ionicons name="chevron-up" size={20} color={theme.textSecondary} />
                </Pressable>
              ) : null}
              {index < selected.length - 1 ? (
                <Pressable
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`${location.name} durağını aşağı taşı`}
                  onPress={() => move(index, 1)}
                >
                  <Ionicons name="chevron-down" size={20} color={theme.textSecondary} />
                </Pressable>
              ) : null}
              <Pressable
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={`${location.name} durağını çıkar`}
                onPress={() => changeStops((prev) => prev.filter((l) => l.id !== location.id))}
              >
                <Ionicons name="close" size={20} color={theme.textSecondary} />
              </Pressable>
            </Card>
          ))}

          {selected.length > 0 ? (
            <TripRoute stops={selected}>
              {routed.length >= 3 ? (
                <>
                  <View style={styles.routeActions}>
                    <Button title="En İyi Sıraya Diz" variant="outline" size="small" onPress={optimize} />
                    <Chip label="İlk durak sabit" selected={keepFirst} onPress={() => setKeepFirst((v) => !v)} />
                  </View>
                  {optimizeNote ? (
                    <ThemedText type="caption" themeColor="textSecondary">{optimizeNote}</ThemedText>
                  ) : null}
                </>
              ) : null}
            </TripRoute>
          ) : null}

          {selected.length < MAX_TRIP_STOPS ? (
            <>
              <TextField
                placeholder="Mekan, ilçe veya kategori ara..."
                value={search}
                onChangeText={setSearch}
                autoCorrect={false}
              />
              {results.map((location) => (
                <Pressable
                  key={location.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${location.name} durağını ekle`}
                  onPress={() => changeStops((prev) => [...prev, location])}
                  style={({ pressed }) => [
                    styles.result,
                    { borderColor: theme.border },
                    pressed && styles.pressed,
                  ]}
                >
                  <PlacePhoto name={location.name} url={location.coverPhotoUrl} />
                  <View style={styles.rowText}>
                    <ThemedText type="small">{location.name}</ThemedText>
                    {location.district ? (
                      <ThemedText type="caption" themeColor="textSecondary">
                        {location.district}
                      </ThemedText>
                    ) : null}
                  </View>
                  <Ionicons name="add-circle-outline" size={22} color={theme.primary} />
                </Pressable>
              ))}
            </>
          ) : null}

          <>
              <ThemedText type="defaultSemiBold">
                Davet et ({invitedIds.length}/{MAX_TRIP_INVITES})
              </ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                Seçtiğin kişilere bildirim gider; kabul edenler planı kendi takviminde görür.
              </ThemedText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {following.map((person) => (
                  <Chip
                    key={person.id}
                    label={person.displayName}
                    selected={invitedIds.includes(person.id)}
                    onPress={() => toggleInvite(person.id)}
                  />
                ))}
              </ScrollView>
              {following.length === 0 ? (
                <Pressable onPress={() => router.push('/search')} accessibilityRole="button">
                  <ThemedText type="small" style={{ color: theme.primary }}>
                    Davet edebilmek için önce birilerini takip et → Gezgin ara
                  </ThemedText>
                </Pressable>
              ) : null}
          </>

          <TextField
            placeholder="Not (isteğe bağlı)"
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={500}
            style={styles.note}
            {...inputProps}
          />

          {error ? <ThemedText style={{ color: theme.danger }}>{error}</ThemedText> : null}
          <Button title={saving ? 'Kaydediliyor...' : 'Planı Kaydet'} disabled={saving} onPress={save} />
        </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { ...ContentColumn, flex: 1 },
  keyboard: { flex: 1 },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.three,
  },
  calendarCard: { padding: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three },
  rowText: { flex: 1 },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.7 },
  note: { minHeight: 80, textAlignVertical: 'top' },
  chips: { gap: Spacing.two },
  routeActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.two },
});
