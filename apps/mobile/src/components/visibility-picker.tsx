import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { CheckInVisibility } from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const OPTIONS = [
  { value: 'public', label: 'Herkes', icon: 'earth-outline' },
  { value: 'close', label: 'Yakın Arkadaşlar', icon: 'star' },
] as const;

/** Check-in'in kimlere görüneceği: herkes ya da yalnızca Yakın Arkadaşlar (gizlilik modu). */
export function VisibilityPicker({
  value,
  onChange,
  closeCount,
  onManage,
  disabled,
}: {
  value: CheckInVisibility;
  onChange: (value: CheckInVisibility) => void;
  /** Yakın Arkadaşlar listesindeki kişi sayısı; null: henüz yüklenmedi. */
  closeCount: number | null;
  onManage: () => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const emptyList = closeCount === 0;

  return (
    <View style={styles.container}>
      <View style={[styles.segment, { backgroundColor: theme.backgroundElement }]}>
        {OPTIONS.map((option) => {
          const selected = value === option.value;
          // Gizli seçenek pudra pembe (Yakın Arkadaşlar), herkese açık adaçayı yeşili.
          const isClose = option.value === 'close';
          const color = selected ? (isClose ? theme.onCta : theme.onPrimary) : theme.textSecondary;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => (option.value === 'close' && emptyList ? onManage() : onChange(option.value))}
              style={({ pressed }) => [
                styles.option,
                selected && { backgroundColor: isClose ? theme.cta : theme.primary },
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name={option.icon} size={15} color={color} />
              <ThemedText type={selected ? 'smallBold' : 'small'} style={{ color }}>
                {option.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.hintRow}>
        <ThemedText type="caption" themeColor="textSecondary" style={styles.hint}>
          {value === 'close'
            ? closeCount
              ? `Yalnızca Yakın Arkadaşlar listendeki ${closeCount} kişi görür.`
              : 'Yalnızca Yakın Arkadaşlar listendekiler görür.'
            : emptyList
              ? 'Gizli paylaşım için önce Yakın Arkadaşlar listeni oluştur.'
              : 'Tüm üyeler görür.'}
        </ThemedText>
        <Pressable onPress={onManage} hitSlop={8} accessibilityRole="link">
          <ThemedText type="caption" style={{ color: theme.primary }}>
            {emptyList ? 'Liste oluştur' : 'Listeyi düzenle'}
          </ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.one },
  segment: { flexDirection: 'row', borderRadius: Radius.pill, padding: 3 },
  option: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    paddingVertical: Spacing.two,
    borderRadius: Radius.pill,
  },
  pressed: { opacity: 0.7 },
  hintRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  hint: { flex: 1 },
});
