import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { TripPoll, WithId } from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { deletePoll, subscribeMyVote, toggleVote } from '@/services/polls';
import { confirmAction } from '@/utils/confirm';

/**
 * Bir gezi anketi. Şıkka dokunmak oy verir; aynı şıkka tekrar dokunmak oyu geri alır,
 * başka şıkka dokunmak oyu taşır. Her şıkta oy sayısı ve yüzdesi yazılı.
 */
export function PollCard({
  tripId,
  poll,
  uid,
  canDelete,
  participantCount,
}: {
  tripId: string;
  poll: WithId<TripPoll>;
  uid: string;
  canDelete: boolean;
  participantCount: number;
}) {
  const theme = useTheme();
  const [myVote, setMyVote] = useState<number | null>(null);
  // Oy durumu okunmadan şıklar kilitli: aksi hâlde var olan oy kaydına yeniden yazılıp reddedilir.
  const [voteLoaded, setVoteLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(
    () =>
      subscribeMyVote(
        tripId,
        poll.id,
        uid,
        (vote) => {
          setMyVote(vote);
          setVoteLoaded(true);
        },
        (e) => setError('Oyun okunamadı: ' + e.message)
      ),
    [tripId, poll.id, uid]
  );

  const total = poll.counts.reduce((sum, n) => sum + n, 0);
  const leader = Math.max(...poll.counts);

  async function choose(option: number) {
    if (busy || !voteLoaded) return;
    setBusy(true);
    setError('');
    try {
      await toggleVote(tripId, poll.id, uid, myVote, option);
    } catch (e) {
      setError('Oy kaydedilemedi: ' + (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    const ok = await confirmAction('Anket silinsin mi?', `"${poll.question}" anketi kaldırılacak.`, 'Sil');
    if (ok) deletePoll(tripId, poll.id).catch((e: Error) => setError('Anket silinemedi: ' + e.message));
  }

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Ionicons name="stats-chart-outline" size={18} color={theme.primary} />
        <ThemedText type="defaultSemiBold" style={styles.question}>
          {poll.question}
        </ThemedText>
        {canDelete ? (
          <Pressable onPress={remove} hitSlop={10} accessibilityRole="button" accessibilityLabel="Anketi sil">
            <Ionicons name="trash-outline" size={16} color={theme.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      {poll.options.map((option, index) => {
        const count = poll.counts[index] ?? 0;
        const share = total > 0 ? count / total : 0;
        const mine = myVote === index;
        return (
          <Pressable
            key={option}
            onPress={() => choose(index)}
            disabled={busy || !voteLoaded}
            accessibilityRole="button"
            accessibilityState={{ selected: mine }}
            accessibilityLabel={`${option}: ${count} oy, yüzde ${Math.round(share * 100)}${mine ? ', senin oyun' : ''}`}
            style={({ pressed }) => [
              styles.option,
              { borderColor: mine ? theme.primary : theme.border },
              pressed && styles.pressed,
            ]}
          >
            <View
              style={[
                styles.fill,
                { width: `${share * 100}%`, backgroundColor: mine ? theme.primarySoft : theme.backgroundElement },
              ]}
            />
            <View style={styles.optionRow}>
              {mine ? <Ionicons name="checkmark-circle" size={18} color={theme.primary} /> : null}
              <ThemedText type={count === leader && count > 0 ? 'smallBold' : 'small'} style={styles.optionText}>
                {option}
              </ThemedText>
              <ThemedText type="smallBold">
                {count} · %{Math.round(share * 100)}
              </ThemedText>
            </View>
          </Pressable>
        );
      })}

      <ThemedText type="caption" themeColor="textSecondary">
        {participantCount} kişiden {total} kişi oy verdi
        {myVote === null ? ' · Oy vermek için bir şıkka dokun' : ' · Geri almak için seçtiğine tekrar dokun'}
      </ThemedText>
      {error ? <ThemedText type="small" style={{ color: theme.danger }}>{error}</ThemedText> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.two },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  question: { flex: 1 },
  option: {
    borderWidth: 1,
    borderRadius: Radius.medium,
    overflow: 'hidden',
    minHeight: 44,
    justifyContent: 'center',
  },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  optionText: { flex: 1 },
  pressed: { opacity: 0.75 },
});
