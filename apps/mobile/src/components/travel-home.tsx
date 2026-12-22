import { View, Image, Pressable, ScrollView, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { panorama } from './brand';
import { ThemedText as T } from './themed-text';
import { ThemedCalendar } from './themed-calendar';
import { Card } from './ui/card';
import { useTheme } from '@/hooks/use-theme';

export function TravelHome() {
  const router = useRouter(),
    t = useTheme();
  const options = [
    ['Takvim', 'calendar-outline', '/calendar', t.accentSoft, t.accent],
    ['Öneriler', 'sparkles-outline', '/recommendations', t.highlightSoft, t.highlight],
    ['Sıralama', 'trophy-outline', '/leaderboard', t.primarySoft, t.primary],
  ] as const;
  return (
    <View style={{ gap: 14, marginBottom: 23 }}>
      <View
        style={{
          borderRadius: 24,
          overflow: 'hidden',
          backgroundColor: '#112E96',
          padding: 22,
          minHeight: 184,
          justifyContent: 'center',
          gap: 17,
        }}
      >
        <Image
          source={panorama}
          style={{ position: 'absolute', right: 0, width: '66%', height: '100%', top: 0 }}
        />
        <LinearGradient
          colors={['#112E96', '#112E96', 'rgba(17,46,150,0)']}
          locations={[0, 0.35, 0.77]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
        <T type="subtitle" style={{ color: 'white', fontSize: 27, lineHeight: 31 }}>
          İstanbul’da{'\n'}sırada neresi?
        </T>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/plan-trip')}
          style={{
            backgroundColor: '#77F0D0',
            borderRadius: 24,
            alignSelf: 'flex-start',
            paddingHorizontal: 15,
            paddingVertical: 10,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Ionicons name="add" size={19} color="#071F55" />
          <T type="smallBold" style={{ color: '#071F55' }}>
            Rota planla
          </T>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 9 }}>
        {options.map(([label, icon, path, bg, color]) => (
          <Pressable
            key={path}
            accessibilityRole="button"
            onPress={() => router.push(path)}
            style={({ pressed }) => ({
              opacity: pressed ? 0.65 : 1,
              flex: 1,
              gap: 5,
              borderRadius: 17,
              alignItems: 'center',
              paddingVertical: 13,
              backgroundColor: bg,
            })}
          >
            <Ionicons name={icon} color={color} size={22} />
            <T type="smallBold" style={{ color }}>
              {label}
            </T>
          </Pressable>
        ))}
      </View>
      <T type="heading">Gezgin akışı</T>
    </View>
  );
}
export function Planner() {
  const router = useRouter();
  return (
    <ScrollView
      style={{ maxWidth: 340 }}
      contentContainerStyle={{ paddingTop: 0, paddingHorizontal: 6, paddingBottom: 24 }}
    >
      <Card>
        <T type="heading">Seyahat takvimim</T>
        <ThemedCalendar
          onDayPress={({ dateString }) =>
            router.push({ pathname: '/calendar', params: { date: dateString } })
          }
        />
        <T type="small" themeColor="textSecondary">
          Günlük rotalarını görmek için bir tarih seç.
        </T>
      </Card>
    </ScrollView>
  );
}
