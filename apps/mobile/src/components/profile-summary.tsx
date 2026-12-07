import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { UserProfile } from '@repo/shared';

import { Avatar } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Radius, Spacing } from '@/constants/theme';
import { useFollowCounts } from '@/hooks/use-follow-counts';
import { subscribeBadges } from '@/services/badges';

/** Profil kartı + puan/check-in/rozet sayıları. Kendi profilin ve başkalarınınki için ortak. */
export function ProfileSummary({
  uid,
  profile,
  followRefreshKey,
  onEditPhoto,
  photoBusy,
  children,
}: {
  uid: string | undefined;
  profile: UserProfile | null;
  /** Değiştiğinde takipçi/takip sayıları yeniden hesaplanır. */
  followRefreshKey?: unknown;
  /** Verilirse avatara dokununca fotoğraf değiştirilir (yalnızca kendi profilinde). */
  onEditPhoto?: () => void;
  photoBusy?: boolean;
  /** Kartın altına eklenecek içerik (ör. email veya takip butonu). */
  children?: ReactNode;
}) {
  const router = useRouter();
  const followCounts = useFollowCounts(uid, followRefreshKey);

  function openList(type: 'followers' | 'following') {
    if (!uid) return;
    router.push({ pathname: '/follows', params: { uid, type, name: profile?.displayName ?? '' } });
  }
  const checkInCount = profile?.visitCount ?? 0;
  // Rozet sayısı kurallarla doğrulanmış gerçek rozetlerden (users/{uid}/badges) gelir.
  const [badgeCount, setBadgeCount] = useState<{ uid: string; count: number } | null>(null);
  useEffect(() => {
    if (!uid) return;
    return subscribeBadges(
      uid,
      (earned) => setBadgeCount({ uid, count: earned.size }),
      (e) => console.log('Rozet sayısı alınamadı:', e.message)
    );
  }, [uid]);

  const stats = [
    { label: 'Toplam Puan', value: profile?.totalPoints ?? 0 },
    { label: 'Check-in', value: checkInCount },
    { label: 'Rozet', value: badgeCount && badgeCount.uid === uid ? badgeCount.count : 0 },
  ];

  return (
    <>
      <Card style={styles.card}>
        {onEditPhoto ? (
          <Pressable
            onPress={onEditPhoto}
            disabled={photoBusy}
            accessibilityRole="button"
            accessibilityLabel="Profil fotoğrafını değiştir"
            style={({ pressed }) => [styles.avatarWrap, (pressed || photoBusy) && styles.dimmed]}
          >
            <Avatar photoUrl={profile?.photoUrl} accountType={profile?.accountType} size={88} />
            <ThemedText type="caption" themeColor="textSecondary">
              {photoBusy ? 'Yükleniyor...' : profile?.photoUrl ? 'Fotoğrafı değiştir' : 'Fotoğraf ekle'}
            </ThemedText>
          </Pressable>
        ) : (
          <View style={styles.avatarWrap}>
            <Avatar photoUrl={profile?.photoUrl} accountType={profile?.accountType} size={88} />
          </View>
        )}
        <ThemedText type="heading">{profile?.displayName ?? 'Yükleniyor...'}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {profile?.accountType === 'couple' ? 'Çift Hesabı' : 'Arkadaş Hesabı'}
        </ThemedText>
        <View style={styles.followRow}>
          <Pressable
            onPress={() => openList('followers')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`${followCounts.followers} takipçi, listeyi aç`}
          >
            <ThemedText type="small" style={styles.followLink}>
              <ThemedText type="smallBold">{followCounts.followers}</ThemedText> takipçi
            </ThemedText>
          </Pressable>
          <Pressable
            onPress={() => openList('following')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`${followCounts.following} takip, listeyi aç`}
          >
            <ThemedText type="small" style={styles.followLink}>
              <ThemedText type="smallBold">{followCounts.following}</ThemedText> takip
            </ThemedText>
          </Pressable>
        </View>
        {children}
      </Card>

      <View style={styles.statsRow}>
        {stats.map((stat) => (
          <Card key={stat.label} style={styles.statBox}>
            <ThemedText type="subtitle" style={styles.statNumber}>
              {stat.value}
            </ThemedText>
            <ThemedText type="caption" themeColor="textSecondary">
              {stat.label}
            </ThemedText>
          </Card>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.four, alignItems: 'center', gap: Spacing.one },
  avatarWrap: { alignItems: 'center', gap: Spacing.one, marginBottom: Spacing.two },
  dimmed: { opacity: 0.6 },
  followRow: { flexDirection: 'row', gap: Spacing.four, marginTop: Spacing.two },
  followLink: { textDecorationLine: 'underline' },
  statsRow: { flexDirection: 'row', gap: Spacing.three },
  statBox: { flex: 1, alignItems: 'center', borderRadius: Radius.medium },
  statNumber: { fontSize: 22, lineHeight: 30 },
});
