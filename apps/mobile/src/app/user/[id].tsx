import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { COLLECTIONS, type CheckIn, type UserProfile, type WithId } from '@repo/shared';

import { BadgeShelf } from '@/components/badge-shelf';
import { BlockButton } from '@/components/block-button';
import { FollowButton } from '@/components/follow-button';
import { ProfileSummary } from '@/components/profile-summary';
import { CheckInPhoto } from '@/components/check-in-photo';
import { PlacePhoto } from '@/components/place-photo';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/ui/back-button';
import { Card } from '@/components/ui/card';
import { ContentColumn, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { db } from '@/firebase';
import { useBlockedUsers } from '@/hooks/use-blocked-users';
import { useFollow } from '@/hooks/use-follow';
import { fetchUserCheckIns } from '@/services/feed';
import { formatDate } from '@/utils/format';

export default function UserProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const viewerUid = user?.uid;
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [checkIns, setCheckIns] = useState<WithId<CheckIn>[]>([]);
  const { isFollowing } = useFollow(id);
  const { blockedIds } = useBlockedUsers();
  const blocked = blockedIds.has(id);

  useEffect(() => {
    if (!id) return;
    return onSnapshot(doc(db, COLLECTIONS.users, id), (snap) => {
      if (snap.exists()) {
        setProfile(snap.data() as UserProfile);
      } else {
        setNotFound(true);
      }
    });
  }, [id]);

  useEffect(() => {
    if (!id || !viewerUid) return;
    let cancelled = false;
    fetchUserCheckIns(viewerUid, id, 20)
      .then((list) => {
        if (!cancelled) setCheckIns(list);
      })
      .catch((error) => {
        console.log('Check-in\'ler alınamadı:', error.message);
      });
    return () => {
      cancelled = true;
    };
  }, [id, viewerUid]);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <FlatList
          data={blocked ? [] : checkIns}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <View style={styles.header}>
              <BackButton />

              {notFound ? (
                <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                  Kullanıcı bulunamadı.
                </ThemedText>
              ) : (
                <>
                  <ProfileSummary uid={id} profile={profile} followRefreshKey={`${isFollowing}-${blocked}`}>
                    <View style={styles.followButtonWrap}>
                      {blocked ? null : <FollowButton userId={id} large />}
                      <BlockButton userId={id} name={profile?.displayName ?? 'Bu kullanıcı'} blocked={blocked} />
                    </View>
                  </ProfileSummary>
                  {blocked ? null : <BadgeShelf uid={id} own={false} />}
                  {blocked ? null : <ThemedText type="defaultSemiBold">{"Son Check-in'ler"}</ThemedText>}
                </>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <Card style={styles.card}>
              <ThemedText type="defaultSemiBold">{item.locationName}</ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                {formatDate(item.createdAt)}
              </ThemedText>
              {item.photoUrl ? (
                <CheckInPhoto url={item.photoUrl} style={styles.photo} />
              ) : (
                <PlacePhoto name={item.locationName} style={styles.placePhoto} />
              )}
              {item.note ? <ThemedText type="small">{item.note}</ThemedText> : null}
            </Card>
          )}
          ListEmptyComponent={
            notFound ? undefined : (
              <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                {blocked ? 'Bu kullanıcıyı engelledin.' : 'Henüz check-in yok.'}
              </ThemedText>
            )
          }
        />
      </SafeAreaView>
    </ThemedView>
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
  header: { gap: Spacing.four, marginBottom: Spacing.three },
  followButtonWrap: { alignSelf: 'stretch', marginTop: Spacing.three },
  list: { gap: Spacing.three, paddingBottom: Spacing.four },
  card: { gap: Spacing.one },
  photo: { marginTop: Spacing.two },
  placePhoto: { width: '100%', aspectRatio: 1.65, borderRadius: Radius.medium, marginTop: Spacing.two },
  emptyText: { textAlign: 'center', marginTop: Spacing.four },
});
