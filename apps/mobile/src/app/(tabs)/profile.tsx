import type { ComponentProps } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';

import { BadgeShelf } from '@/components/badge-shelf';
import { ThemeSwitch } from '@/components/brand';
import { ProfileSummary } from '@/components/profile-summary';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Card } from '@/components/ui/card';
import { ContentColumn, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useProfilePhoto } from '@/hooks/use-profile-photo';
import { useTheme } from '@/hooks/use-theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Başlıktaki yuvarlak simge düğmesi. */
function HeaderButton({ icon, label, href }: { icon: IconName; label: string; href: Href }) {
  const router = useRouter();
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={() => router.push(href)}
      style={({ pressed }) => [
        styles.headerButton,
        { backgroundColor: theme.backgroundElement },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={20} color={theme.text} />
    </Pressable>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { user, profile } = useAuth();
  const { photoBusy, editPhoto } = useProfilePhoto();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.titleRow}>
            <ThemedText type="subtitle" style={styles.title}>
              Profil
            </ThemedText>
            <ThemeSwitch />
            <HeaderButton icon="trophy-outline" label="Lider tablosu" href="/leaderboard" />
            <HeaderButton icon="menu" label="Ayarlar ve gizlilik" href="/settings" />
          </View>

          <ProfileSummary uid={user?.uid} profile={profile} onEditPhoto={editPhoto} photoBusy={photoBusy} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="İstatistiklerim: ziyaretlerin, grafikler ve zevk profilin"
            onPress={() => router.push('/stats')}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Card style={styles.statsLink}>
              <View style={[styles.statsIcon, { backgroundColor: theme.primarySoft }]}>
                <Ionicons name="bar-chart-outline" size={22} color={theme.primary} />
              </View>
              <View style={styles.statsText}>
                <ThemedText type="defaultSemiBold">İstatistiklerim</ThemedText>
                <ThemedText type="caption" themeColor="textSecondary">
                  Ziyaretlerin, grafikler ve zevk profilin
                </ThemedText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.textSecondary} />
            </Card>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Gezgin Wrapped ${new Date().getFullYear()}: yılının özeti`}
            onPress={() => router.push('/wrapped')}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Card style={[styles.statsLink, { backgroundColor: theme.highlightSoft }]}>
              <View style={[styles.statsIcon, { backgroundColor: theme.cta }]}>
                <Ionicons name="gift-outline" size={22} color={theme.onCta} />
              </View>
              <View style={styles.statsText}>
                <ThemedText type="defaultSemiBold">Gezgin Wrapped {new Date().getFullYear()}</ThemedText>
                <ThemedText type="caption" themeColor="textSecondary">
                  Yılının özeti ve paylaşılabilir kartın
                </ThemedText>
              </View>
              <Ionicons name="chevron-forward" size={20} color={theme.textSecondary} />
            </Card>
          </Pressable>

          {user ? <BadgeShelf uid={user.uid} own /> : null}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { ...ContentColumn, flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  title: { flex: 1 },
  headerButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  statsLink: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  statsIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  statsText: { flex: 1, gap: 2 },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.five,
    gap: Spacing.four,
  },
});
