import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import type { AccountType } from '@repo/shared';

import { useTheme } from '@/hooks/use-theme';
import { photoThumbnail } from '@/services/photos';

/** Profil fotoğrafı; yoksa hesap türüne göre renkli daire içinde simge. */
export function Avatar({
  photoUrl,
  accountType,
  size,
}: {
  photoUrl?: string;
  accountType?: AccountType;
  size: number;
}) {
  const theme = useTheme();
  const shape = { width: size, height: size, borderRadius: size / 2 };
  const label = accountType === 'couple' ? 'Çift hesabı' : 'Arkadaş grubu';

  if (photoUrl) {
    return (
      <Image
        // Retina ekranlar için iki katı çözünürlükte, kare kırpılmış kopya.
        source={{ uri: photoThumbnail(photoUrl, size * 2) }}
        style={[shape, { backgroundColor: theme.backgroundElement }]}
        contentFit="cover"
        transition={150}
        accessibilityLabel={`${label} profil fotoğrafı`}
      />
    );
  }

  return (
    <View
      style={[
        styles.fallback,
        shape,
        { backgroundColor: accountType === 'couple' ? theme.primarySoft : theme.accentSoft },
      ]}
      accessibilityLabel={`${label}, profil fotoğrafı yok`}
    >
      {/* Fotoğraf yoksa hesap türü simgesi: çiftlere kalp, arkadaş gruplarına kişiler. */}
      <Ionicons
        name={accountType === 'couple' ? 'heart' : 'people'}
        size={size * 0.54}
        color={accountType === 'couple' ? theme.primary : theme.accent}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
