import { useEffect, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { COLLECTIONS, type CheckIn, type WithId } from '@repo/shared';

import { CheckInPhoto } from '@/components/check-in-photo';
import { DeleteCheckInButton } from '@/components/delete-check-in-button';
import { localPhoto, PlacePhoto } from '@/components/place-photo';
import { LoadError } from '@/components/load-error';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FadeInItem } from '@/components/ui/motion';
import { Tag } from '@/components/ui/tag';
import { ContentColumn, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { db } from '@/firebase';
import { useTheme } from '@/hooks/use-theme';
import { loadOffline, saveOffline } from '@/services/offline-cache';
import { formatDate } from '@/utils/format';

/** Geçmiş 50'şer yüklenir; bütün geçmişi tek seferde canlı dinlemek büyüdükçe pahalılaşır. */
const PAGE_SIZE = 50;

export default function RoutesScreen() {
  const { user } = useAuth();
  const theme = useTheme();
  const router = useRouter();
  const [checkIns, setCheckIns] = useState<WithId<CheckIn>[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [pageCount, setPageCount] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const max = pageCount * PAGE_SIZE;

  // Çevrimdışı açılışta canlı dinleme veri getiremez; son kaydedilen geçmiş gösterilir.
  useEffect(() => {
    if (!user) return;
    let active = true;
    loadOffline<WithId<CheckIn>[]>(`routes:${user.uid}`).then((cached) => {
      if (!active || !cached) return;
      setCheckIns((current) => (current.length ? current : cached.data));
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;

    const q = query(
      collection(db, COLLECTIONS.checkIns),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(max)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((docItem) => ({
          id: docItem.id,
          ...docItem.data(),
        })) as WithId<CheckIn>[];
        if (snapshot.metadata.fromCache) {
          // Bağlantı yokken SDK'nın bellek önbelleği boş dönebilir; kayıtlı geçmişi ezmesin.
          if (items.length) setCheckIns(items);
        } else {
          setCheckIns(items);
          saveOffline(`routes:${user.uid}`, items).catch(() => {});
        }
        setLoadFailed(false);
        setLoading(false);
      },
      (error) => {
        console.log('Check-in\'ler dinlenemedi:', error.message);
        setLoadFailed(true);
        setLoading(false);
      }
    );
  }, [user, max, attempt]);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <FlatList
          data={checkIns}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListHeaderComponent={
            <>
              <ThemedText type="subtitle" style={styles.title}>
                Rotalarım
              </ThemedText>

              <Button
                title="Takvimim ve Gün Rotaları"
                variant="outline"
                onPress={() => router.push('/calendar')}
                style={styles.calendarButton}
              />

              <ThemedText type="defaultSemiBold" style={styles.sectionTitle}>
                {"Geçmiş Check-in'ler"}
              </ThemedText>
            </>
          }
          renderItem={({ item, index }) => (
            <FadeInItem index={index}>
              <Card style={styles.card}>
                {item.photoUrl ? (
                  <CheckInPhoto url={item.photoUrl} size={240} style={styles.cardPhoto} />
                ) : localPhoto(item.locationName) ? (
                  <PlacePhoto name={item.locationName} style={styles.cardPhoto} />
                ) : (
                  <View style={[styles.cardIcon, { backgroundColor: theme.accentSoft }]}>
                    <ThemedText style={styles.cardEmoji}>📍</ThemedText>
                  </View>
                )}
                <View style={styles.cardContent}>
                  <View style={styles.cardTitleRow}>
                    <ThemedText type="defaultSemiBold" style={styles.cardTitle}>
                      {item.locationName}
                    </ThemedText>
                    {/* Liste onSnapshot ile dinlendiği için silinen check-in kendiliğinden kaybolur. */}
                    <DeleteCheckInButton checkIn={item} />
                  </View>
                  <ThemedText type="caption" themeColor="textSecondary">
                    {formatDate(item.createdAt)}
                  </ThemedText>
                  {item.note ? <ThemedText type="small">{item.note}</ThemedText> : null}
                  {item.points ? <Tag label={`+${item.points} puan`} /> : null}
                </View>
              </Card>
            </FadeInItem>
          )}
          ListFooterComponent={
            checkIns.length >= max ? (
              <Button
                title="Daha eski check-in'leri göster"
                variant="outline"
                size="small"
                onPress={() => setPageCount((n) => n + 1)}
              />
            ) : undefined
          }
          ListEmptyComponent={
            loadFailed && !loading ? (
              <LoadError
                what="Check-in'lerin"
                onRetry={() => {
                  setLoading(true);
                  setAttempt((n) => n + 1);
                }}
              />
            ) : (
              <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                {loading
                  ? 'Yükleniyor...'
                  : "Henüz bir check-in yapmadın. Keşfet sekmesinden bir mekan seçip ilk check-in'ini yap!"}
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
  title: { marginBottom: Spacing.three },
  calendarButton: { marginBottom: Spacing.four },
  sectionTitle: { marginBottom: Spacing.three },
  list: { gap: Spacing.three, paddingBottom: Spacing.four },
  card: { flexDirection: 'row', padding: 0, overflow: 'hidden' },
  cardIcon: { width: 72, alignItems: 'center', justifyContent: 'center' },
  cardEmoji: { fontSize: 28, lineHeight: 34 },
  cardPhoto: { width: 96, aspectRatio: undefined, height: '100%', minHeight: 96, borderRadius: 0 },
  cardContent: { flex: 1, padding: Spacing.three, gap: Spacing.one },
  cardTitleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  cardTitle: { flex: 1 },
  emptyText: { textAlign: 'center', marginTop: Spacing.four },
});
