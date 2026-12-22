import { Tabs, TabList, TabTrigger, TabSlot, TabTriggerSlotProps, TabListProps } from 'expo-router/ui';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, PressableProps, View, ScrollView, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText as T } from './themed-text';
import { Brand, ThemeSwitch } from './brand';
import { useTheme } from '@/hooks/use-theme';

const links = [
  ['index', '/', 'Akış', 'home'],
  ['explore', '/explore', 'Keşfet', 'compass'],
  ['routes', '/routes', 'Rotalar', 'map'],
  ['profile', '/profile', 'Profil', 'person'],
] as const;
const shortcuts = [
  ['/calendar', 'Takvim', 'calendar-outline'],
  ['/stats', 'İstatistikler', 'bar-chart-outline'],
  ['/leaderboard', 'Lider tablosu', 'trophy-outline'],
] as const;
const useWide = () => useWindowDimensions().width >= 900;
export default function AppTabs() {
  const wide = useWide(),
    t = useTheme();
  return (
    <Tabs
      style={{ flex: 1, flexDirection: wide ? 'row-reverse' : 'column', backgroundColor: t.background }}
    >
      <TabSlot style={{ flex: 1, minWidth: 0 }} />
      <TabList asChild>
        <Menu>
          {links.map(([name, href, title, icon]) => (
            <TabTrigger key={name} name={name} href={href} asChild>
              <Entry icon={icon}>{title}</Entry>
            </TabTrigger>
          ))}
        </Menu>
      </TabList>
    </Tabs>
  );
}
function Entry({
  children,
  isFocused,
  icon,
  ...props
}: TabTriggerSlotProps & { icon: (typeof links)[number][3] }) {
  const wide = useWide(),
    t = useTheme();
  const color = wide ? (isFocused ? '#122B86' : '#F2F5FF') : isFocused ? t.primary : t.textSecondary;
  return (
    <Pressable
      {...(props as PressableProps)}
      style={({ pressed }) => ({
        flex: wide ? undefined : 1,
        opacity: pressed ? 0.7 : 1,
        backgroundColor: isFocused ? (wide ? '#FFFFFF' : t.primarySoft) : 'transparent',
        borderRadius: 16,
        flexDirection: wide ? 'row' : 'column',
        gap: wide ? 14 : 3,
        alignItems: 'center',
        padding: wide ? 14 : 6,
      })}
    >
      <Ionicons
        name={
          isFocused
            ? icon
            : icon === 'home'
              ? 'home-outline'
              : icon === 'map'
                ? 'map-outline'
                : icon === 'person'
                  ? 'person-outline'
                  : 'compass-outline'
        }
        color={color}
        size={21}
      />
      <T
        type={wide ? 'defaultSemiBold' : 'caption'}
        style={{ color, fontWeight: isFocused ? 800 : 600 }}
      >
        {children}
      </T>
    </Pressable>
  );
}
function Menu({ children, ...rest }: TabListProps) {
  const wide = useWide(),
    router = useRouter(),
    t = useTheme(),
    { bottom } = useSafeAreaInsets();
  if (!wide)
    return (
      <View
        {...rest}
        style={{
          flexDirection: 'row',
          padding: 8,
          paddingBottom: 8 + bottom,
          backgroundColor: t.surface,
          borderTopWidth: 1,
          borderColor: t.border,
        }}
      >
        {children}
      </View>
    );
  return (
    <View
      {...rest}
      style={{
        width: 242,
        margin: 16,
        marginRight: 0,
        borderRadius: 26,
        backgroundColor: '#102D91',
        overflow: 'hidden',
      }}
    >
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 30, flexGrow: 1, gap: 8 }}>
        <Brand inverse />
        <View style={{ height: 28 }} />
        {children}
        <T
          type="caption"
          style={{
            color: '#BDCDFF',
            letterSpacing: 1.5,
            marginTop: 28,
            marginLeft: 14,
            marginBottom: 6,
          }}
        >
          SEYAHATİM
        </T>
        {shortcuts.map(([href, name, icon]) => (
          <Pressable
            key={href}
            onPress={() => router.push(href)}
            style={({ pressed }) => ({
              opacity: pressed ? 0.6 : 1,
              flexDirection: 'row',
              padding: 14,
              gap: 14,
            })}
          >
            <Ionicons name={icon} size={20} color="#DDE7FF" />
            <T type="smallBold" style={{ color: 'white' }}>
              {name}
            </T>
          </Pressable>
        ))}
        <View style={{ flex: 1, minHeight: 28 }} />
        <ThemeSwitch label />
      </ScrollView>
    </View>
  );
}
