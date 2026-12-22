import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  BADGE_BONUS_POINTS,
  DUPLICATE_CHECKIN_WINDOW_HOURS,
  MAX_CHECKIN_TAGS,
  MAX_PLACE_INVITES,
  POINTS_PER_CHECKIN,
  type CheckInVisibility,
  type Location,
  type UserProfile,
  type WithId,
} from '@repo/shared';

import { LocationMap } from '@/components/location-map';
import { PhotoPicker } from '@/components/photo-picker';
import { localPhoto } from '@/components/place-photo';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WeatherCard } from '@/components/weather-card';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Tag } from '@/components/ui/tag';
import { TextField } from '@/components/ui/text-field';
import { VisibilityPicker } from '@/components/visibility-picker';
import { VoiceNoteRecorder } from '@/components/voice-note';
import { ContentColumn, OnPhoto, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useRecommender } from '@/hooks/use-recommender';
import { useScrollToInput } from '@/hooks/use-scroll-to-input';
import { useTheme } from '@/hooks/use-theme';
import { checkForNewBadges } from '@/services/badges';
import { createCheckIn } from '@/services/checkins';
import { subscribeCloseFriends } from '@/services/close-friends';
import { uploadVoiceNote, type RecordedVoiceNote } from '@/services/voice-notes';
import { inviteToPlace } from '@/services/invites';
import { directionsUrl, fetchLocation } from '@/services/locations';
import { isOnline } from '@/services/offline-cache';
import { enqueueCheckIn } from '@/services/offline-queue';
import { fetchFollowList } from '@/services/users';
import {
  isPhotoUploadConfigured,
  photoThumbnail,
  uploadPhoto,
  type PickedPhoto,
} from '@/services/photos';

export default function LocationDetailScreen() {
  const { id, checkin } = useLocalSearchParams<{ id: string; checkin?: string }>();
  // QR kodundan gelindi: sayfa check-in formuna kaydırılır.
  const fromQr = checkin === '1';
  const { user, profile } = useAuth();
  const theme = useTheme();
  const { scrollRef, inputProps } = useScrollToInput();
  const router = useRouter();
  const { data: recommender } = useRecommender();

  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });
  // Parallax: aşağı kaydırırken fotoğraf içerikten yavaş kayar; yukarı çekince esneyip büyür.
  const heroStyle = useAnimatedStyle(() => {
    const y = scrollY.get();
    return {
      transform: [
        { translateY: interpolate(y, [-HERO_HEIGHT, 0, HERO_HEIGHT], [-HERO_HEIGHT / 2, 0, HERO_HEIGHT * 0.4], Extrapolation.CLAMP) },
        { scale: interpolate(y, [-HERO_HEIGHT, 0], [2, 1], Extrapolation.CLAMP) },
      ],
    };
  });

  const [location, setLocation] = useState<WithId<Location> | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'notFound'>('loading');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [voiceNote, setVoiceNote] = useState<RecordedVoiceNote | null>(null);
  const [saving, setSaving] = useState<false | 'uploading' | 'saving'>(false);
  const [following, setFollowing] = useState<WithId<UserProfile>[]>([]);
  const [taggedIds, setTaggedIds] = useState<string[]>([]);
  const [visibility, setVisibility] = useState<CheckInVisibility>('public');
  const [closeIds, setCloseIds] = useState<string[] | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteIds, setInviteIds] = useState<string[]>([]);
  const [inviting, setInviting] = useState(false);
  const [inviteMessage, setInviteMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetchLocation(id)
      .then((result) => {
        if (cancelled) return;
        setLocation(result);
        setStatus(result ? 'ready' : 'notFound');
      })
      .catch((error) => {
        console.log('Mekan yüklenemedi:', error.message);
        if (!cancelled) setStatus('notFound');
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!fromQr || status !== 'ready') return;
    // İçerik yerleştikten sonra (kapak fotoğrafı ve harita) en alta, check-in formuna kaydırılır.
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 400);
    return () => clearTimeout(timer);
  }, [fromQr, status, scrollRef]);

  const uid = user?.uid;
  useEffect(() => {
    if (!uid) return;
    fetchFollowList(uid, 'following')
      .then(setFollowing)
      .catch((error) => console.log('Takip listesi alınamadı:', error.message));
  }, [uid]);

  useEffect(() => {
    if (!uid) return;
    return subscribeCloseFriends(uid, setCloseIds, (error) =>
      console.log('Yakın Arkadaşlar alınamadı:', error.message)
    );
  }, [uid]);

  // Gizli check-in'i yalnızca Yakın Arkadaşlar görebildiği için yalnızca onlar etiketlenebilir.
  const tagCandidates =
    visibility === 'close' ? following.filter((person) => closeIds?.includes(person.id)) : following;
  const effectiveTags = taggedIds.filter((tagId) => tagCandidates.some((person) => person.id === tagId));

  function toggleTag(personId: string) {
    setTaggedIds((prev) =>
      prev.includes(personId)
        ? prev.filter((value) => value !== personId)
        : prev.length < MAX_CHECKIN_TAGS
          ? [...prev, personId]
          : prev
    );
  }

  function toggleInvite(personId: string) {
    setInviteMessage('');
    setInviteIds((prev) =>
      prev.includes(personId)
        ? prev.filter((value) => value !== personId)
        : prev.length < MAX_PLACE_INVITES
          ? [...prev, personId]
          : prev
    );
  }

  async function sendInvites() {
    if (!user || !profile || !location || inviteIds.length === 0) return;
    setInviting(true);
    try {
      const { sent, duplicate, failed } = await inviteToPlace(
        user.uid,
        profile.displayName,
        { id: location.id, name: location.name },
        inviteIds
      );
      setInviteMessage(
        [
          sent ? `${sent} kişiye "Buraya gidelim" daveti gönderildi.` : '',
          duplicate ? `${duplicate} kişiye gönderilemedi; bugün bu mekan için zaten davet göndermiş olabilirsin.` : '',
          failed ? `${failed} kişiye bağlantı sorunu yüzünden gönderilemedi, tekrar dene.` : '',
        ]
          .filter(Boolean)
          .join(' ')
      );
      // Ağ hatası alanlar seçili kalır; tekrar denenebilir.
      if (!failed) setInviteIds([]);
    } catch (error: any) {
      setInviteMessage('Davet gönderilemedi: ' + error.message);
    } finally {
      setInviting(false);
    }
  }

  async function handleCheckIn() {
    if (!user || !location) return;

    setMessage('');

    // Bağlantı yoksa check-in cihazda sıraya alınır; internet gelince kendiliğinden paylaşılır.
    if (!(await isOnline())) {
      if (photo || voiceNote) {
        setMessage(
          'İnternet bağlantısı yok. Çevrimdışıyken fotoğraf ve sesli not eklenemez; bunları kaldırırsan check-in sıraya alınır.'
        );
        return;
      }
      try {
        await enqueueCheckIn({
          uid: user.uid,
          actorName: profile?.displayName ?? 'Bir Gezgin',
          location: { id: location.id, name: location.name },
          note: note.trim(),
          taggedIds: effectiveTags,
          visibility,
        });
        setMessage('İnternet bağlantısı yok. Check-in sıraya alındı; bağlantı gelince otomatik paylaşılacak.');
        setNote('');
        setTaggedIds([]);
      } catch (error: any) {
        setMessage('Check-in sıraya alınamadı: ' + error.message);
      }
      return;
    }

    let photoUrl: string | undefined;
    if (photo) {
      setSaving('uploading');
      try {
        photoUrl = await uploadPhoto(photo);
      } catch (error: any) {
        setMessage('Fotoğraf yüklenemedi: ' + error.message);
        setSaving(false);
        return;
      }
    }

    let voice: { url: string; seconds: number } | undefined;
    if (voiceNote) {
      setSaving('uploading');
      try {
        voice = { url: await uploadVoiceNote(voiceNote), seconds: voiceNote.seconds };
      } catch (error: any) {
        setMessage('Sesli not yüklenemedi: ' + error.message);
        setSaving(false);
        return;
      }
    }

    setSaving('saving');
    createCheckIn({
      uid: user.uid,
      actorName: profile?.displayName ?? 'Bir Gezgin',
      location: { id: location.id, name: location.name },
      note: note.trim(),
      photoUrl,
      taggedIds: effectiveTags,
      visibility,
      voiceNote: voice,
    })
      .then(({ points }) => {
        setMessage(
          points > 0
            ? `Check-in başarılı! +${points} puan kazandın.`
            : `Check-in kaydedildi. Bu mekana son ${DUPLICATE_CHECKIN_WINDOW_HOURS} saatte zaten check-in yaptığın için puan verilmedi.`
        );
        setNote('');
        setPhoto(null);
        setVoiceNote(null);
        setTaggedIds([]);
        // Bu check-in yeni bir rozet kazandırdıysa mesaja eklenir.
        checkForNewBadges(user.uid)
          .then((won) => {
            if (won.length) {
              setMessage(
                (prev) =>
                  `${prev}\n🎉 Yeni rozet: ${won.map((b) => b.title).join(', ')} (+${won.length * BADGE_BONUS_POINTS} puan)`
              );
            }
          })
          .catch((error) => console.log('Rozetler denetlenemedi:', error.message));
      })
      .catch((error) => {
        setMessage('Hata: ' + error.message);
      })
      .finally(() => {
        setSaving(false);
      });
  }

  if (status !== 'ready' || !location) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={[styles.safeArea, styles.content]}>
          <BackButton />
          <ThemedText themeColor="textSecondary" style={styles.centered}>
            {status === 'loading' ? 'Yükleniyor...' : 'Mekan bulunamadı.'}
          </ThemedText>
        </SafeAreaView>
      </ThemedView>
    );
  }

  const coordinates = location.coordinates;

  // Mekan-mekan benzerliği (öneri modelinin işbirlikçi filtreleme matrisi): aynı kişilerin gittiği yerler.
  const alsoVisited = [...(recommender?.model.similarities.get(location.id) ?? new Map<string, number>())]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .flatMap(([otherId, similarity]) => {
      const other = recommender?.locationsById.get(otherId);
      return other ? [{ location: other, similarity }] : [];
    });

  // Kapak fotoğrafı olmayan bilinen mekanlarda uygulamayla gelen fotoğraf kullanılır.
  const local = location.coverPhotoUrl ? undefined : localPhoto(location.name);
  const credit = local?.credit ?? location.coverPhotoCredit;
  const link = local?.source ?? location.coverPhotoSource;
  const hasCover = !!location.coverPhotoUrl || !!local;

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={hasCover ? ['left', 'right', 'bottom'] : undefined}>
        {/* iOS'ta klavye boşluğunu ScrollView kendisi ayarlar; ikisi birlikte çakışır. */}
        <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'android' ? 'padding' : undefined}>
        <Animated.ScrollView
          ref={scrollRef}
          automaticallyAdjustKeyboardInsets
          onScroll={onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
        >
          {hasCover ? (
            <View style={styles.hero}>
              <Animated.View style={[StyleSheet.absoluteFill, heroStyle]}>
                <Image
                  source={local?.image ?? { uri: photoThumbnail(location.coverPhotoUrl!, 1200, 900) }}
                  style={[StyleSheet.absoluteFill, { backgroundColor: theme.backgroundElement }]}
                  contentFit="cover"
                  transition={250}
                  accessibilityLabel={`${location.name} fotoğrafı`}
                />
              </Animated.View>
              {/* Üstte hafif koyu geçiş: saat ve pil simgeleri açık fotoğraflarda da okunur. */}
              <LinearGradient colors={[OnPhoto.scrim, 'transparent']} style={styles.heroTopShade} />
              <View style={[styles.heroBack, { top: insets.top + Spacing.two }]}>
                <BackButton floating />
              </View>
            </View>
          ) : null}

          <View
            style={[
              styles.content,
              hasCover && [styles.sheet, { backgroundColor: theme.background }],
            ]}
          >
            {hasCover ? null : <BackButton />}

            {credit ? (
              <Pressable
                disabled={!link}
                onPress={() => link && Linking.openURL(link)}
                hitSlop={6}
              >
                <ThemedText type="caption" themeColor="textSecondary">
                  Fotoğraf: {credit}
                  {link ? ' · Wikimedia Commons' : ''}
                </ThemedText>
              </Pressable>
            ) : null}

            <View style={styles.titleBlock}>
              <ThemedText type="subtitle">{location.name}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {[location.category, location.district].filter(Boolean).join(' · ')}
                {location.rating ? (
                  <ThemedText type="smallBold" style={{ color: theme.highlight }}>
                    {'  '}★ {location.rating.toFixed(1)}
                  </ThemedText>
                ) : null}
              </ThemedText>
              <View style={styles.tagRow}>
                {location.isSponsored ? <Tag label="Sponsorlu" /> : null}
                {location.isFree ? <Tag label="Ücretsiz Giriş" tone="accent" /> : null}
              </View>
            </View>

            <ThemedText>{location.description}</ThemedText>

            {location.isSponsored && location.sponsorInfo ? (
              <Card style={[styles.sponsorCard, { borderColor: theme.highlight }]}>
                <ThemedText type="smallBold">{location.sponsorInfo.name}</ThemedText>
                {location.sponsorInfo.offer ? (
                  <ThemedText type="small">{location.sponsorInfo.offer}</ThemedText>
                ) : null}
              </Card>
            ) : null}

            {coordinates ? (
              <>
                <WeatherCard coordinates={coordinates} />
                <LocationMap
                  locations={[location]}
                  interactive={false}
                  initialRegion={{ ...coordinates, latitudeDelta: 0.01, longitudeDelta: 0.01 }}
                  style={styles.map}
                />
                <Button
                  title="Yol Tarifi Al"
                  variant="outline"
                  onPress={() => Linking.openURL(directionsUrl(location, Platform.OS))}
                />
              </>
            ) : null}

            {alsoVisited.length > 0 ? (
              <View style={styles.alsoVisited}>
                <ThemedText type="defaultSemiBold">Buraya gidenler şuralara da gitti</ThemedText>
                {alsoVisited.map(({ location: other, similarity }) => (
                  <Pressable
                    key={other.id}
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/location/[id]', params: { id: other.id } })}
                    style={({ pressed }) => [styles.alsoRow, { borderColor: theme.border }, pressed && { opacity: 0.7 }]}
                  >
                    <View style={styles.inviteTitle}>
                      <ThemedText type="small">{other.name}</ThemedText>
                      <ThemedText type="caption" themeColor="textSecondary">
                        {[other.category, other.district].filter(Boolean).join(' · ')}
                      </ThemedText>
                    </View>
                    <Tag label={`%${Math.round(similarity * 100)} benzer`} />
                  </Pressable>
                ))}
              </View>
            ) : null}

            {user ? (
              <Card style={styles.inviteCard}>
                <Pressable
                  style={styles.inviteHead}
                  onPress={() => setInviteOpen((open) => !open)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: inviteOpen }}
                >
                  <Ionicons name="paper-plane-outline" size={20} color={theme.primary} />
                  <View style={styles.inviteTitle}>
                    <ThemedText type="defaultSemiBold">Arkadaşını davet et</ThemedText>
                    <ThemedText type="caption" themeColor="textSecondary">
                      Takip ettiklerine &quot;Buraya gidelim&quot; bildirimi gönder
                    </ThemedText>
                  </View>
                  <Ionicons name={inviteOpen ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textSecondary} />
                </Pressable>
                {inviteOpen && following.length === 0 ? (
                  <Pressable onPress={() => router.push('/search')} accessibilityRole="button">
                    <ThemedText type="small" style={{ color: theme.primary }}>
                      Davet edebilmek için önce birilerini takip et → Gezgin ara
                    </ThemedText>
                  </Pressable>
                ) : null}
                {inviteOpen && following.length > 0 ? (
                  <>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tagChips}>
                      {following.map((person) => (
                        <Chip
                          key={person.id}
                          label={person.displayName}
                          selected={inviteIds.includes(person.id)}
                          onPress={() => toggleInvite(person.id)}
                        />
                      ))}
                    </ScrollView>
                    <Button
                      title={inviting ? 'Gönderiliyor...' : `Davet Gönder (${inviteIds.length}/${MAX_PLACE_INVITES})`}
                      variant="outline"
                      size="small"
                      disabled={inviting || inviteIds.length === 0}
                      onPress={sendInvites}
                    />
                  </>
                ) : null}
                {inviteMessage ? <ThemedText type="small">{inviteMessage}</ThemedText> : null}
              </Card>
            ) : null}

            <View style={styles.checkIn}>
              {fromQr ? (
                <View style={[styles.qrBanner, { backgroundColor: theme.primarySoft }]}>
                  <Ionicons name="qr-code-outline" size={18} color={theme.primary} />
                  <ThemedText type="small" style={styles.qrText}>
                    QR kodu okutuldu: {location.name} için check-in yapmaya hazırsın.
                  </ThemedText>
                </View>
              ) : null}
              {isPhotoUploadConfigured ? (
                <>
                  <ThemedText type="smallBold">Fotoğraf (isteğe bağlı)</ThemedText>
                  <PhotoPicker photo={photo} onChange={setPhoto} disabled={!!saving} />
                </>
              ) : null}

              <ThemedText type="smallBold">Not (isteğe bağlı)</ThemedText>
              <TextField
                style={styles.noteInput}
                placeholder="Bu mekanda neler yaşadın?"
                value={note}
                onChangeText={setNote}
                maxLength={500}
                multiline
                {...inputProps}
              />
              {isPhotoUploadConfigured ? (
                <VoiceNoteRecorder value={voiceNote} onChange={setVoiceNote} disabled={!!saving} />
              ) : null}
              {tagCandidates.length > 0 ? (
                <>
                  <ThemedText type="smallBold">
                    Birlikte gittiklerin ({effectiveTags.length}/{MAX_CHECKIN_TAGS})
                  </ThemedText>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tagChips}>
                    {tagCandidates.map((person) => (
                      <Chip
                        key={person.id}
                        label={person.displayName}
                        selected={effectiveTags.includes(person.id)}
                        onPress={() => toggleTag(person.id)}
                      />
                    ))}
                  </ScrollView>
                </>
              ) : null}
              <ThemedText type="smallBold">Kimler görsün?</ThemedText>
              <VisibilityPicker
                value={visibility}
                onChange={setVisibility}
                closeCount={closeIds?.length ?? null}
                onManage={() => router.push('/settings/close-friends')}
                disabled={!!saving}
              />
              <Button
                title={
                  saving === 'uploading'
                    ? 'Yükleniyor...'
                    : saving === 'saving'
                      ? 'Kaydediliyor...'
                      : `Check-in Yap (+${POINTS_PER_CHECKIN} Puan)`
                }
                onPress={handleCheckIn}
                disabled={!!saving}
              />
              {message ? (
                <ThemedText type="small" style={styles.centered}>
                  {message}
                </ThemedText>
              ) : null}
            </View>
          </View>
        </Animated.ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const HERO_HEIGHT = 340;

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
  hero: { height: HERO_HEIGHT, overflow: 'hidden' },
  heroTopShade: { position: 'absolute', top: 0, left: 0, right: 0, height: 110 },
  heroBack: { position: 'absolute', left: Spacing.three },
  // İçerik, fotoğrafın üstüne hafifçe binen yuvarlak köşeli bir sayfa gibi başlar.
  sheet: {
    marginTop: -Spacing.four,
    borderTopLeftRadius: Radius.large + 6,
    borderTopRightRadius: Radius.large + 6,
    paddingTop: Spacing.four,
  },
  titleBlock: { gap: Spacing.one },
  tagRow: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one },
  sponsorCard: { gap: Spacing.one },
  inviteCard: { gap: Spacing.three },
  inviteHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  inviteTitle: { flex: 1 },
  alsoVisited: { gap: Spacing.one },
  alsoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  map: { height: 180 },
  checkIn: { gap: Spacing.two, marginTop: Spacing.three },
  tagChips: { gap: Spacing.two },
  noteInput: { minHeight: 96, textAlignVertical: 'top' },
  qrBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.medium,
  },
  qrText: { flex: 1 },
  centered: { textAlign: 'center' },
});
