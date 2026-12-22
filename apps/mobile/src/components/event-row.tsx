import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as WebBrowser from 'expo-web-browser';
import type { CultureEvent } from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { Tag } from '@/components/ui/tag';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** 'YYYY-MM-DD' → "10 Ocak". */
export function shortDay(key: string) {
  return new Date(`${key}T12:00:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' });
}

/**
 * Bir tiyatro seansı ya da sergi. Solda seans saati (sergide simge ya da afiş),
 * dokununca etkinliğin resmî sayfası (bilet ve ayrıntılar) uygulama içi tarayıcıda açılır.
 */
export function EventRow({ event, compact = false }: { event: CultureEvent; compact?: boolean }) {
  const theme = useTheme();
  const isExhibition = event.kind === 'sergi';
  const where = [event.venue, event.district].filter(Boolean).join(' · ');

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${event.title}, ${where}${event.time ? `, saat ${event.time}` : ''}${event.soldOut ? ', tükendi' : ''}`}
      onPress={() => WebBrowser.openBrowserAsync(event.url)}
      style={({ pressed }) => [styles.row, { borderColor: theme.border }, pressed && styles.pressed]}
    >
      <View style={[styles.lead, { backgroundColor: isExhibition ? theme.accentSoft : theme.primarySoft }]}>
        {event.imageUrl && !compact ? (
          <Image source={{ uri: event.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
        ) : event.time && !isExhibition ? (
          <ThemedText type="smallBold" style={{ color: theme.primary }}>
            {event.time}
          </ThemedText>
        ) : (
          <Ionicons name={isExhibition ? 'image-outline' : 'film-outline'} size={22} color={theme.accent} />
        )}
      </View>

      <View style={styles.text}>
        <ThemedText type="smallBold" numberOfLines={2}>
          {event.title}
        </ThemedText>
        <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
          {where}
        </ThemedText>
        {isExhibition ? (
          <ThemedText type="caption" themeColor="textSecondary">
            {event.openEnded
              ? 'Devam ediyor'
              : event.endDate !== event.startDate
                ? `Son gün: ${shortDay(event.endDate)}`
                : `${shortDay(event.startDate)}${event.time ? `, saat ${event.time}` : ''}`}
          </ThemedText>
        ) : null}
        {!compact && (event.soldOut || event.audience === 'cocuk' || event.free) ? (
          <View style={styles.tags}>
            {event.soldOut ? <Tag label="Tükendi" tone="highlight" /> : null}
            {event.audience === 'cocuk' ? <Tag label="Çocuk" tone="accent" /> : null}
            {event.free ? <Tag label="Ücretsiz" /> : null}
          </View>
        ) : null}
      </View>

      {compact && event.soldOut ? (
        <ThemedText type="caption" style={{ color: theme.highlight }}>
          Tükendi
        </ThemedText>
      ) : (
        <Ionicons name="open-outline" size={16} color={theme.textSecondary} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pressed: { opacity: 0.7 },
  lead: {
    width: 56,
    height: 56,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  text: { flex: 1, gap: Spacing.half },
  tags: { flexDirection: 'row', gap: Spacing.one, marginTop: Spacing.half, flexWrap: 'wrap' },
});
