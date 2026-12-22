import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNetInfo } from '@react-native-community/netinfo';

import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import { flushPendingCheckIns } from '@/services/offline-queue';

/**
 * Bağlantı durumu: çevrimdışıyken ekranın altında küçük bir uyarı gösterir; bağlantı
 * geri gelince (ve uygulama açılınca) bekleyen check-in'leri gönderir.
 */
export function OfflineStatus() {
  const { user } = useAuth();
  const uid = user?.uid;
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isConnected, isInternetReachable } = useNetInfo();
  // Bilinmiyorsa (null) bağlı sayılır; uyarı yalnızca kesin kopuklukta görünür.
  const offline = isConnected === false || isInternetReachable === false;

  useEffect(() => {
    if (!uid || offline || isConnected === null) return;
    flushPendingCheckIns(uid).then((sent) => {
      if (sent) console.log(`${sent} bekleyen check-in gönderildi.`);
    });
  }, [uid, offline, isConnected]);

  if (!offline || !uid) return null;

  return (
    <View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + BottomTabInset + Spacing.two }]}>
      <View style={[styles.pill, { backgroundColor: theme.text }]}>
        <Ionicons name="cloud-offline-outline" size={16} color={theme.background} />
        <ThemedText type="caption" style={{ color: theme.background }}>
          Çevrimdışısın · kayıtlı veriler gösteriliyor
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.pill,
  },
});
