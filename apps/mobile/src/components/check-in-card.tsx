import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';

import { Avatar } from '@/components/avatar';
import { CheckInPhoto } from '@/components/check-in-photo';
import { PlacePhoto } from '@/components/place-photo';
import { DeleteCheckInButton } from '@/components/delete-check-in-button';
import { LikeButton } from '@/components/like-button';
import { ReportCheckInButton } from '@/components/report-check-in-button';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Tag } from '@/components/ui/tag';
import { VoiceNotePlayer } from '@/components/voice-note';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import type { FeedItem } from '@/services/feed';
import { formatDate } from '@/utils/format';

/** Akışta ve paylaşım detayında gösterilen check-in kartı. */
export function CheckInCard({
  item,
  onDeleted,
  showCommentButton = true,
  footer,
}: {
  item: FeedItem;
  onDeleted?: () => void;
  /** Detay ekranında yorumlar zaten altta olduğu için düğme gizlenir. */
  showCommentButton?: boolean;
  /** Kartın altına eklenecek ek bilgi (ör. "Sana göre" gerekçesi). */
  footer?: React.ReactNode;
}) {
  const router = useRouter();
  const theme = useTheme();
  const { user } = useAuth();

  function openProfile(userId: string) {
    if (userId === user?.uid) router.navigate('/(tabs)/profile');
    else router.push({ pathname: '/user/[id]', params: { id: userId } });
  }

  function openComments() {
    router.push({ pathname: '/check-in/[id]', params: { id: item.id } });
  }

  return (
    <Card style={styles.card}>
      <View style={styles.topRow}>
        <Pressable style={styles.headerRow} onPress={() => openProfile(item.userId)}>
          <Avatar photoUrl={item.authorPhotoUrl} accountType={item.accountType} size={36} />
          <View style={styles.headerText}>
            <ThemedText type="defaultSemiBold">{item.displayName}</ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">
              {item.accountType === 'couple' ? 'Çift' : 'Arkadaş Grubu'} · {formatDate(item.createdAt)}
            </ThemedText>
          </View>
        </Pressable>
        <DeleteCheckInButton checkIn={item} onDeleted={onDeleted} />
        <ReportCheckInButton checkIn={item} />
      </View>

      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/location/[id]', params: { id: item.locationId } })}
      >
        <Tag label={item.locationName} tone="accent" />
      </Pressable>
      {item.visibility === 'close' ? (
        <View style={styles.closeRow} accessibilityLabel="Yalnızca Yakın Arkadaşlar görebilir">
          <Tag label="★ Yakın Arkadaşlar" tone="highlight" />
        </View>
      ) : null}

      {item.taggedNames.length > 0 ? (
        <ThemedText type="caption" themeColor="textSecondary">
          Birlikte: {item.taggedNames.join(', ')}
        </ThemedText>
      ) : null}

      {item.photoUrl ? (
        <CheckInPhoto url={item.photoUrl} />
      ) : (
        <PlacePhoto name={item.locationName} style={styles.placePhoto} />
      )}

      {item.note ? <ThemedText type="small">{item.note}</ThemedText> : null}
      {item.voiceNoteUrl && item.voiceNoteSeconds ? (
        <VoiceNotePlayer url={item.voiceNoteUrl} seconds={item.voiceNoteSeconds} />
      ) : null}

      <View style={styles.footer}>
        <View style={styles.actions}>
          <LikeButton checkInId={item.id} initialCount={item.likeCount ?? 0} />
          {showCommentButton ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Yorumlar, ${item.commentCount ?? 0}`}
              onPress={openComments}
              hitSlop={8}
              style={({ pressed }) => [styles.commentButton, pressed && styles.pressed]}
            >
              <Ionicons name="chatbubble-outline" size={20} color={theme.textSecondary} />
              <ThemedText type="smallBold" themeColor="textSecondary">
                {item.commentCount ?? 0}
              </ThemedText>
            </Pressable>
          ) : null}
        </View>
        {item.points ? <Tag label={`+${item.points} puan`} /> : null}
      </View>
      {footer}
    </Card>
  );
}

const styles = StyleSheet.create({
  placePhoto: { width: '100%', aspectRatio: 1.65, borderRadius: Radius.medium },
  card: { gap: Spacing.two },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  headerRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerText: { flex: 1 },
  closeRow: { flexDirection: 'row' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.four },
  commentButton: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: Spacing.one },
  pressed: { opacity: 0.6 },
});
