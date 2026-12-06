import { useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MAX_COMMENT_LENGTH, type Comment, type WithId } from '@repo/shared';

import { CheckInCard } from '@/components/check-in-card';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/ui/back-button';
import { TextField } from '@/components/ui/text-field';
import { ContentColumn, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useBlockedUsers } from '@/hooks/use-blocked-users';
import { useTheme } from '@/hooks/use-theme';
import { addComment, deleteComment, subscribeComments } from '@/services/comments';
import { fetchFeedItem, type FeedItem } from '@/services/feed';
import { confirmAction } from '@/utils/confirm';

function formatTime(comment: Comment) {
  const date = comment.createdAt?.toDate?.();
  if (!date) return 'şimdi';
  return date.toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** /check-in/[id] — tek paylaşım ve yorumları. */
export default function CheckInDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, profile } = useAuth();
  const theme = useTheme();
  const router = useRouter();
  const { blockedIds } = useBlockedUsers();
  const [item, setItem] = useState<FeedItem | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'notFound'>('loading');
  const [comments, setComments] = useState<WithId<Comment>[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef<FlatList<WithId<Comment>>>(null);

  useEffect(() => {
    let cancelled = false;
    fetchFeedItem(id)
      .then((result) => {
        if (cancelled) return;
        setItem(result);
        setStatus(result ? 'ready' : 'notFound');
      })
      .catch((e: Error) => {
        console.log('Paylaşım yüklenemedi:', e.message);
        if (!cancelled) setStatus('notFound');
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    return subscribeComments(id, setComments, (e) => setError('Yorumlar yüklenemedi: ' + e.message));
  }, [id]);

  const visible = comments.filter((c) => !blockedIds.has(c.userId));
  const isOwner = !!user && item?.userId === user.uid;

  async function send() {
    const clean = text.trim();
    if (!clean || !user || !profile || !item) return;
    setSending(true);
    setError('');
    try {
      await addComment(user.uid, profile.displayName, item, clean);
      setText('');
      setItem((prev) => (prev ? { ...prev, commentCount: (prev.commentCount ?? 0) + 1 } : prev));
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 200);
    } catch (e) {
      const err = e as { code?: string; message: string };
      setError(
        err.code === 'permission-denied'
          ? 'Yorum gönderilemedi. Bu kişiyle aranızda engel olabilir.'
          : 'Yorum gönderilemedi: ' + err.message
      );
    } finally {
      setSending(false);
    }
  }

  async function remove(comment: WithId<Comment>) {
    const ok = await confirmAction('Yorum silinsin mi?', `"${comment.text.slice(0, 60)}"`, 'Sil');
    if (!ok) return;
    deleteComment(id, comment.id)
      .then(() =>
        setItem((prev) => (prev ? { ...prev, commentCount: Math.max(0, (prev.commentCount ?? 1) - 1) } : prev))
      )
      .catch((e: Error) => setError('Yorum silinemedi: ' + e.message));
  }

  function openProfile(userId: string) {
    if (userId === user?.uid) router.navigate('/(tabs)/profile');
    else router.push({ pathname: '/user/[id]', params: { id: userId } });
  }

  if (status !== 'ready' || !item) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={[styles.safeArea, styles.padded]}>
          <BackButton />
          <ThemedText themeColor="textSecondary" style={styles.centered}>
            {status === 'loading' ? 'Yükleniyor...' : 'Bu paylaşım kaldırılmış.'}
          </ThemedText>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <FlatList
            ref={listRef}
            data={visible}
            keyExtractor={(c) => c.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <View style={styles.header}>
                <BackButton />
                <CheckInCard item={item} showCommentButton={false} onDeleted={() => router.back()} />
                <ThemedText type="heading">Yorumlar ({item.commentCount ?? visible.length})</ThemedText>
              </View>
            }
            renderItem={({ item: comment }) => {
              const canDelete = user && (comment.userId === user.uid || isOwner);
              return (
                <View style={[styles.comment, { backgroundColor: theme.backgroundElement }]}>
                  <View style={styles.commentText}>
                    <Pressable onPress={() => openProfile(comment.userId)} hitSlop={4}>
                      <ThemedText type="smallBold">{comment.userName}</ThemedText>
                    </Pressable>
                    <ThemedText type="small">{comment.text}</ThemedText>
                    <ThemedText type="caption" themeColor="textSecondary">
                      {formatTime(comment)}
                    </ThemedText>
                  </View>
                  {canDelete ? (
                    <Pressable
                      onPress={() => remove(comment)}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel="Yorumu sil"
                    >
                      <Ionicons name="trash-outline" size={16} color={theme.textSecondary} />
                    </Pressable>
                  ) : null}
                </View>
              );
            }}
            ListEmptyComponent={
              <ThemedText themeColor="textSecondary" style={styles.centered}>
                İlk yorumu sen yaz.
              </ThemedText>
            }
          />

          <View style={[styles.composer, { borderTopColor: theme.border, backgroundColor: theme.background }]}>
            {error ? <ThemedText type="small" style={{ color: theme.danger }}>{error}</ThemedText> : null}
            <View style={styles.inputRow}>
              <TextField
                style={styles.input}
                placeholder="Yorum yaz..."
                value={text}
                onChangeText={setText}
                maxLength={MAX_COMMENT_LENGTH}
                multiline
              />
              <Pressable
                onPress={send}
                disabled={sending || !text.trim()}
                accessibilityRole="button"
                accessibilityLabel="Yorumu gönder"
                style={({ pressed }) => [
                  styles.send,
                  { backgroundColor: theme.primary, opacity: sending || !text.trim() ? 0.4 : pressed ? 0.7 : 1 },
                ]}
              >
                <Ionicons name="send" size={18} color={theme.onPrimary} />
              </Pressable>
            </View>
            {text.length > MAX_COMMENT_LENGTH - 50 ? (
              <ThemedText type="caption" themeColor="textSecondary">
                {text.length}/{MAX_COMMENT_LENGTH}
              </ThemedText>
            ) : null}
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
  list: { paddingHorizontal: Spacing.four, paddingTop: Spacing.four, paddingBottom: Spacing.four, gap: Spacing.two },
  header: { gap: Spacing.three, marginBottom: Spacing.two },
  comment: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.medium,
  },
  commentText: { flex: 1, gap: 2 },
  composer: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
    gap: Spacing.one,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two },
  input: { flex: 1, maxHeight: 110 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  centered: { textAlign: 'center', marginTop: Spacing.three },
});
