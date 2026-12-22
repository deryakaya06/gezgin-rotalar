import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { BADGE_BONUS_POINTS, BADGES, evaluateBadge, type BadgeId, type BadgeStatus } from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { claimNewBadges, fetchBadgeInputs, subscribeBadges, type EarnedBadges } from '@/services/badges';

type IconName = ComponentProps<typeof Ionicons>['name'];

/**
 * Rozet rafı. own ise bütün rozetler ilerlemeleriyle gösterilir ve hak edilenler ekran her
 * açıldığında otomatik yazılır; başkasının profilinde yalnızca kazanılanlar görünür.
 */
export function BadgeShelf({ uid, own }: { uid: string; own: boolean }) {
  const theme = useTheme();
  const [earned, setEarned] = useState<EarnedBadges | null>(null);
  const [statuses, setStatuses] = useState<Partial<Record<BadgeId, BadgeStatus>>>({});
  const [selected, setSelected] = useState<BadgeId | null>(null);
  // Raf kapalı başlar; başlıktaki madalyaya dokununca açılır.
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState<string[]>([]);

  useEffect(
    () => subscribeBadges(uid, setEarned, (e) => console.log('Rozetler yüklenemedi:', e.message)),
    [uid]
  );

  const earnedKey = earned ? [...earned.keys()].sort().join(',') : null;
  useFocusEffect(
    useCallback(() => {
      if (!own || earnedKey === null) return;
      let cancelled = false;
      const known = new Map(earnedKey ? earnedKey.split(',').map((id) => [id as BadgeId, null]) : []);
      fetchBadgeInputs(uid)
        .then(async (inputs) => {
          if (cancelled) return;
          setStatuses(Object.fromEntries(BADGES.map((b) => [b.id, evaluateBadge(b.id, inputs)])));
          const won = await claimNewBadges(uid, known, inputs);
          if (!cancelled && won.length) setFresh(won.map((b) => b.title));
        })
        .catch((e: Error) => console.log('Rozet ilerlemesi hesaplanamadı:', e.message));
      return () => {
        cancelled = true;
      };
    }, [own, uid, earnedKey])
  );

  if (!earned) return null;
  const visible = own ? BADGES : BADGES.filter((b) => earned.has(b.id));
  const detail = BADGES.find((b) => b.id === selected);

  return (
    <View style={styles.section}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Rozetler, ${earned.size} / ${BADGES.length} kazanıldı`}
        style={({ pressed }) => [styles.toggle, { backgroundColor: theme.surface, shadowColor: theme.shadow }, pressed && styles.pressed]}
      >
        <View style={[styles.toggleIcon, { backgroundColor: theme.primary }]}>
          <Ionicons name="ribbon-outline" size={20} color={theme.onPrimary} />
        </View>
        <ThemedText type="defaultSemiBold" style={styles.toggleText}>
          Rozetler
        </ThemedText>
        <ThemedText type="smallBold" themeColor="textSecondary">
          {earned.size}/{BADGES.length}
        </ThemedText>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textSecondary} />
      </Pressable>
      {fresh.length > 0 ? (
        <Card style={[styles.fresh, { backgroundColor: theme.highlightSoft }]}>
          <ThemedText type="smallBold">🎉 Yeni rozet: {fresh.join(', ')}</ThemedText>
        </Card>
      ) : null}
      {!open ? null : visible.length === 0 ? (
        <ThemedText type="small" themeColor="textSecondary">Henüz rozet yok.</ThemedText>
      ) : (
        <View style={styles.grid}>
          {visible.map((badge) => {
            const has = earned.has(badge.id);
            const status = statuses[badge.id];
            return (
              <Pressable
                key={badge.id}
                style={({ pressed }) => [styles.badge, pressed && styles.pressed]}
                onPress={() => setSelected(selected === badge.id ? null : badge.id)}
                accessibilityRole="button"
                accessibilityLabel={`${badge.title}: ${has ? 'kazanıldı' : badge.description}`}
              >
                <View
                  style={[
                    styles.medal,
                    {
                      backgroundColor: has
                        ? badge.themed
                          ? theme.cta
                          : theme.primary
                        : badge.themed
                          ? theme.highlightSoft
                          : theme.backgroundElement,
                    },
                    selected === badge.id && { borderColor: theme.highlight, borderWidth: 2 },
                  ]}
                >
                  <Ionicons
                    name={badge.icon as IconName}
                    size={26}
                    color={has ? (badge.themed ? theme.onCta : theme.onPrimary) : badge.themed ? theme.highlight : theme.textSecondary}
                  />
                </View>
                <ThemedText type="caption" numberOfLines={1} themeColor={has ? undefined : 'textSecondary'}>
                  {badge.title}
                </ThemedText>
                {own && !has && status ? (
                  <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
                    <View
                      style={[
                        styles.fill,
                        { width: `${(status.progress / status.target) * 100}%`, backgroundColor: theme.highlight },
                      ]}
                    />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}
      {open && detail ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.detail}>
          {detail.title}: {detail.description} (+{BADGE_BONUS_POINTS} puan)
          {earned.get(detail.id)
            ? ` · ${earned.get(detail.id)!.toLocaleDateString('tr-TR')} tarihinde kazanıldı`
            : own && statuses[detail.id]
              ? ` · ${statuses[detail.id]!.progress}/${statuses[detail.id]!.target}`
              : ''}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.large,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 2,
  },
  toggleIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  toggleText: { flex: 1 },
  fresh: { paddingVertical: Spacing.two },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: Spacing.three },
  badge: { width: '25%', alignItems: 'center', gap: 4, paddingHorizontal: 2 },
  medal: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  track: { width: 44, height: 4, borderRadius: Radius.pill, overflow: 'hidden' },
  fill: { height: '100%' },
  detail: { textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
