import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  COLLECTIONS,
  MAX_MESSAGE_LENGTH,
  MAX_POLL_OPTIONS,
  type Location,
  type PlannedTrip,
  type TripMessage,
  type TripPoll,
  type WithId,
} from '@repo/shared';

import { PollCard } from '@/components/poll-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TripRoute } from '@/components/trip-route';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { TextField } from '@/components/ui/text-field';
import { ContentColumn, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { db } from '@/firebase';
import { useTheme } from '@/hooks/use-theme';
import { fetchLocation } from '@/services/locations';
import { createPoll, subscribePolls } from '@/services/polls';
import { deleteTripMessage, sendTripMessage, subscribeTripMessages } from '@/services/trip-chat';
import { fetchUsers } from '@/services/users';
import { confirmAction } from '@/utils/confirm';

type Tab = 'rota' | 'sohbet' | 'anketler';

function formatDay(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' });
}

function formatTime(message: TripMessage) {
  const date = message.createdAt?.toDate?.();
  return date ? date.toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'şimdi';
}

/** Yeni anket formu: soru ve 2–4 şık. */
function NewPollForm({ tripId, uid }: { tripId: string; uid: string }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    const clean = options.map((o) => o.trim()).filter(Boolean);
    if (question.trim().length < 2) return setError('Soruyu yaz.');
    if (clean.length < 2) return setError('En az iki şık gir.');
    if (new Set(clean).size !== clean.length) return setError('Şıklar birbirinden farklı olmalı.');
    setSaving(true);
    setError('');
    try {
      await createPoll(tripId, uid, question.trim(), clean);
      setQuestion('');
      setOptions(['', '']);
      setOpen(false);
    } catch (e) {
      setError('Anket açılamadı: ' + (e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return <Button title="Yeni Anket Aç" variant="outline" size="small" onPress={() => setOpen(true)} />;
  }

  return (
    <Card style={styles.form}>
      <ThemedText type="defaultSemiBold">Yeni anket</ThemedText>
      <TextField placeholder="Soru (ör. Hangi gün gidelim?)" value={question} onChangeText={setQuestion} maxLength={120} />
      {options.map((option, index) => (
        <View key={index} style={styles.optionInput}>
          <TextField
            style={styles.flex}
            placeholder={`${index + 1}. şık`}
            value={option}
            onChangeText={(text) => setOptions((prev) => prev.map((o, i) => (i === index ? text : o)))}
            maxLength={60}
          />
          {options.length > 2 ? (
            <Pressable
              hitSlop={10}
              onPress={() => setOptions((prev) => prev.filter((_, i) => i !== index))}
              accessibilityRole="button"
              accessibilityLabel={`${index + 1}. şıkkı kaldır`}
            >
              <Ionicons name="close" size={20} color={theme.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      ))}
      {options.length < MAX_POLL_OPTIONS ? (
        <Pressable onPress={() => setOptions((prev) => [...prev, ''])} hitSlop={8} accessibilityRole="button">
          <ThemedText type="smallBold" style={{ color: theme.primary }}>
            + Şık ekle ({options.length}/{MAX_POLL_OPTIONS})
          </ThemedText>
        </Pressable>
      ) : null}
      {error ? <ThemedText type="small" style={{ color: theme.danger }}>{error}</ThemedText> : null}
      <View style={styles.formActions}>
        <Button title={saving ? 'Açılıyor...' : 'Anketi Aç'} size="small" disabled={saving} onPress={save} />
        <Button title="Vazgeç" size="small" variant="outline" onPress={() => setOpen(false)} />
      </View>
    </Card>
  );
}

/** /trip/[id] — gezi planı, katılımcılar, grup sohbeti ve anketler (yalnızca sahibi ve katılanlar). */
export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, profile } = useAuth();
  const theme = useTheme();
  const uid = user?.uid;
  const [trip, setTrip] = useState<WithId<PlannedTrip> | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'denied'>('loading');
  const [names, setNames] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<Tab>('rota');
  const [stops, setStops] = useState<WithId<Location>[]>([]);
  const [messages, setMessages] = useState<WithId<TripMessage>[]>([]);
  const [polls, setPolls] = useState<WithId<TripPoll>[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef<FlatList<WithId<TripMessage>>>(null);

  useEffect(() => {
    if (!id) return;
    return onSnapshot(
      doc(db, COLLECTIONS.plannedTrips, id),
      (snap) => {
        if (!snap.exists()) return setStatus('denied');
        setTrip({ id: snap.id, ...(snap.data() as PlannedTrip) });
        setStatus('ready');
      },
      () => setStatus('denied')
    );
  }, [id]);

  const participantIds = useMemo(
    () => (trip ? [trip.userId, ...(trip.memberIds ?? [])] : []),
    [trip]
  );
  const isParticipant = !!uid && participantIds.includes(uid);

  // Duraklar planlanan sırayla yüklenir; silinmiş mekan adıyla, konumsuz kalır.
  const stopsKey = trip ? trip.locationIds.join(',') : '';
  const stopNames = trip?.locationNames;
  useEffect(() => {
    if (!stopsKey) return;
    const ids = stopsKey.split(',');
    let cancelled = false;
    Promise.all(ids.map((locationId) => fetchLocation(locationId).catch(() => null)))
      .then((found) => {
        if (cancelled) return;
        setStops(
          found.map(
            (location, index) =>
              location ?? ({ id: ids[index], name: stopNames?.[index] ?? 'Mekan' } as WithId<Location>)
          )
        );
      });
    return () => {
      cancelled = true;
    };
    // stopNames yalnızca yedek ad; duraklar değişmedikçe yeniden yüklemeye gerek yok.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsKey]);

  const peopleKey = participantIds.join(',');
  useEffect(() => {
    if (!peopleKey) return;
    fetchUsers(peopleKey.split(','))
      .then((users) => setNames(Object.fromEntries(users.map((u) => [u.id, u.displayName]))))
      .catch((e: Error) => console.log('Katılımcılar yüklenemedi:', e.message));
  }, [peopleKey]);

  // Sohbet ve anketler yalnızca katılımcıya açıktır (bekleyen davetli planı görür ama sohbeti göremez).
  useEffect(() => {
    if (!id || !isParticipant) return;
    const stopMessages = subscribeTripMessages(id, setMessages, (e) => setError('Mesajlar yüklenemedi: ' + e.message));
    const stopPolls = subscribePolls(id, setPolls, (e) => setError('Anketler yüklenemedi: ' + e.message));
    return () => {
      stopMessages();
      stopPolls();
    };
  }, [id, isParticipant]);

  useEffect(() => {
    if (tab === 'sohbet' && messages.length) setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
  }, [messages.length, tab]);

  async function send() {
    const clean = text.trim();
    if (!clean || !uid || !profile || !id) return;
    setSending(true);
    setError('');
    try {
      await sendTripMessage(id, uid, profile.displayName, clean);
      setText('');
    } catch (e) {
      setError('Mesaj gönderilemedi: ' + (e as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function removeMessage(message: WithId<TripMessage>) {
    if (!id) return;
    const ok = await confirmAction('Mesaj silinsin mi?', `"${message.text.slice(0, 60)}"`, 'Sil');
    if (ok) deleteTripMessage(id, message.id).catch((e: Error) => setError('Mesaj silinemedi: ' + e.message));
  }

  if (status !== 'ready' || !trip || !uid) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={[styles.safeArea, styles.padded]}>
          <BackButton />
          <ThemedText themeColor="textSecondary" style={styles.centered}>
            {status === 'loading' ? 'Yükleniyor...' : 'Bu geziyi görme iznin yok ya da gezi silinmiş.'}
          </ThemedText>
        </SafeAreaView>
      </ThemedView>
    );
  }

  const nameOf = (personId: string) => (personId === uid ? 'Sen' : (names[personId] ?? 'Gezgin'));

  const header = (
    <View style={styles.header}>
      <BackButton />
      <ThemedText type="subtitle">{trip.title}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {formatDay(trip.date)} · Planlayan: {nameOf(trip.userId)}
      </ThemedText>
      <View style={styles.people}>
        {participantIds.map((personId) => (
          <View key={personId} style={[styles.person, { backgroundColor: theme.primarySoft }]}>
            <ThemedText type="caption" style={{ color: theme.primary }}>
              {nameOf(personId)}
            </ThemedText>
          </View>
        ))}
        {(trip.invitedIds ?? []).length > 0 ? (
          <ThemedText type="caption" themeColor="textSecondary">
            +{trip.invitedIds!.length} kişi yanıt bekliyor
          </ThemedText>
        ) : null}
      </View>
      {isParticipant ? (
        <View style={styles.tabs}>
          <Chip label="Rota" selected={tab === 'rota'} onPress={() => setTab('rota')} />
          <Chip label={`Sohbet (${messages.length})`} selected={tab === 'sohbet'} onPress={() => setTab('sohbet')} />
          <Chip label={`Anketler (${polls.length})`} selected={tab === 'anketler'} onPress={() => setTab('anketler')} />
        </View>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          Sohbeti ve anketleri görmek için takviminden daveti kabul et.
        </ThemedText>
      )}
      {error ? <ThemedText type="small" style={{ color: theme.danger }}>{error}</ThemedText> : null}
    </View>
  );

  if (!isParticipant || tab !== 'sohbet') {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {header}
            {!isParticipant || tab === 'rota' ? (
              stops.length > 0 ? (
                <TripRoute stops={stops} showStops />
              ) : (
                <ThemedText themeColor="textSecondary" style={styles.centered}>Rota yükleniyor...</ThemedText>
              )
            ) : (
              <>
                <NewPollForm tripId={trip.id} uid={uid} />
                {polls.map((poll) => (
                  <PollCard
                    key={poll.id}
                    tripId={trip.id}
                    poll={poll}
                    uid={uid}
                    canDelete={poll.createdBy === uid || trip.userId === uid}
                    participantCount={participantIds.length}
                  />
                ))}
                {polls.length === 0 ? (
                  <ThemedText themeColor="textSecondary" style={styles.centered}>
                    Henüz anket yok. Tarih, buluşma yeri ya da durak için oylama aç.
                  </ThemedText>
                ) : null}
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(m) => m.id}
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={header}
            renderItem={({ item }) => {
              const mine = item.userId === uid;
              return (
                <Pressable
                  onLongPress={mine ? () => removeMessage(item) : undefined}
                  accessibilityHint={mine ? 'Silmek için basılı tut' : undefined}
                  style={[
                    styles.bubble,
                    mine
                      ? [styles.mine, { backgroundColor: theme.primary }]
                      : [styles.theirs, { backgroundColor: theme.backgroundElement }],
                  ]}
                >
                  {mine ? null : <ThemedText type="smallBold">{item.userName}</ThemedText>}
                  <ThemedText type="small" style={mine ? { color: theme.onPrimary } : undefined}>
                    {item.text}
                  </ThemedText>
                  <ThemedText
                    type="caption"
                    style={[styles.time, { color: mine ? theme.onPrimary : theme.textSecondary }]}
                  >
                    {formatTime(item)}
                  </ThemedText>
                </Pressable>
              );
            }}
            ListEmptyComponent={
              <ThemedText themeColor="textSecondary" style={styles.centered}>
                Henüz mesaj yok. Buluşma saatini konuşmaya başla.
              </ThemedText>
            }
          />
          <View style={[styles.composer, { borderTopColor: theme.border, backgroundColor: theme.background }]}>
            <TextField
              style={styles.input}
              placeholder="Mesaj yaz..."
              value={text}
              onChangeText={setText}
              maxLength={MAX_MESSAGE_LENGTH}
              multiline
            />
            <Pressable
              onPress={send}
              disabled={sending || !text.trim()}
              accessibilityRole="button"
              accessibilityLabel="Mesajı gönder"
              style={({ pressed }) => [
                styles.send,
                { backgroundColor: theme.primary, opacity: sending || !text.trim() ? 0.4 : pressed ? 0.7 : 1 },
              ]}
            >
              <Ionicons name="send" size={18} color={theme.onPrimary} />
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { ...ContentColumn, flex: 1 },
  flex: { flex: 1 },
  padded: { paddingHorizontal: Spacing.four, paddingTop: Spacing.four, gap: Spacing.three },
  scroll: { paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: Spacing.four, gap: Spacing.two },
  header: { gap: Spacing.two, marginBottom: Spacing.two },
  people: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.one },
  person: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: Radius.pill },
  tabs: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.two },
  bubble: { maxWidth: '82%', paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 2 },
  mine: { alignSelf: 'flex-end', borderRadius: Radius.medium, borderBottomRightRadius: 4 },
  theirs: { alignSelf: 'flex-start', borderRadius: Radius.medium, borderBottomLeftRadius: 4 },
  time: { opacity: 0.75, alignSelf: 'flex-end' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: { flex: 1, maxHeight: 110 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  form: { gap: Spacing.two },
  optionInput: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  formActions: { flexDirection: 'row', gap: Spacing.two },
  centered: { textAlign: 'center', marginTop: Spacing.three },
});
