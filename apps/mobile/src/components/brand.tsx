import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import { ThemedText as T } from './themed-text';
import { useTheme } from '@/hooks/use-theme';
import { useColorScheme, selectTheme } from '@/hooks/use-color-scheme';
export function ThemeSwitch({ label = false }) {
  const dark = useColorScheme() === 'dark',
    t = useTheme();
  const title = dark ? 'Gündüz modu' : 'Gece modu';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={() => selectTheme(dark ? 'light' : 'dark')}
      style={({ pressed }) => ({
        backgroundColor: t.backgroundElement,
        flexDirection: 'row',
        gap: 9,
        alignItems: 'center',
        justifyContent: 'center',
        height: 42,
        paddingHorizontal: 12,
        borderRadius: 22,
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <Ionicons name={dark ? 'sunny' : 'moon'} size={18} color={dark ? '#FFCE79' : t.primary} />
      {label && <T type="smallBold">{title}</T>}
    </Pressable>
  );
}
export function Brand({ inverse = false }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 9, alignItems: 'center' }}>
      <View style={{ backgroundColor: inverse ? '#74EBD1' : t.primary, borderRadius: 14, padding: 7 }}>
        <Ionicons name="navigate" size={24} color={inverse ? '#112C87' : t.onPrimary} />
      </View>
      <T type="heading" style={{ fontSize: 17, letterSpacing: -0.6, color: inverse ? 'white' : t.text }}>
        Gezgin Rotalar
      </T>
    </View>
  );
}
export const panorama = require('../../assets/istanbul/bogaz.jpg');
