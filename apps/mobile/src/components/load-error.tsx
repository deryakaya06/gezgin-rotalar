import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Yükleme hatası: "veri yok" mesajıyla karışmasın diye ayrı gösterilir, yeniden deneme sunar.
 */
export function LoadError({ what, onRetry }: { what: string; onRetry: () => void }) {
  const theme = useTheme();
  return (
    <View style={styles.box}>
      <Ionicons name="cloud-offline-outline" size={28} color={theme.textSecondary} />
      <ThemedText themeColor="textSecondary" style={styles.text}>
        {what} yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.
      </ThemedText>
      <Button title="Tekrar dene" variant="outline" size="small" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.five, paddingHorizontal: Spacing.four },
  text: { textAlign: 'center' },
});
