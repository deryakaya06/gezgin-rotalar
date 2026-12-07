import { Tabs, TabList, TabTrigger, TabSlot, TabTriggerSlotProps, TabListProps } from 'expo-router/ui';
import { Pressable, PressableProps, View, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Bu genişliğin altında marka yazısı gizlenir ve sekmeler eşit genişliğe yayılır. */
const COMPACT_WIDTH = 560;

/**
 * Web'deki alt sekme çubuğu. Çubuk sayfanın üstüne binmez, düzenin bir parçasıdır:
 * içerik çubuğun üstünde biter, sayfanın en altındaki düğmeler kapanmaz.
 */
export default function AppTabs() {
  const theme = useTheme();
  return (
    <Tabs style={[styles.root, { backgroundColor: theme.background }]}>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="index" href="/" asChild>
            <TabButton>Akış</TabButton>
          </TabTrigger>
          <TabTrigger name="explore" href="/explore" asChild>
            <TabButton>Keşfet</TabButton>
          </TabTrigger>
          <TabTrigger name="routes" href="/routes" asChild>
            <TabButton>Rotalar</TabButton>
          </TabTrigger>
          <TabTrigger name="profile" href="/profile" asChild>
            <TabButton>Profil</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

function TabButton({ children, isFocused, ...props }: TabTriggerSlotProps) {
  const theme = useTheme();
  const compact = useWindowDimensions().width < COMPACT_WIDTH;
  return (
    <Pressable
      {...(props as PressableProps)}
      style={({ pressed }) => [compact && styles.compactButton, pressed && styles.pressed]}
    >
      <View
        style={[
          styles.tabButtonView,
          compact && styles.compactButtonView,
          { backgroundColor: isFocused ? theme.primarySoft : 'transparent' },
        ]}
      >
        <ThemedText
          type={isFocused ? 'smallBold' : 'small'}
          numberOfLines={1}
          style={{ color: isFocused ? theme.primary : theme.textSecondary }}
        >
          {children}
        </ThemedText>
      </View>
    </Pressable>
  );
}

function CustomTabList(props: TabListProps) {
  const compact = useWindowDimensions().width < COMPACT_WIDTH;
  // Telefon tarayıcısında ana ekran çizgisinin üstünde kalsın.
  const bottom = useSafeAreaInsets().bottom;
  return (
    <View
      {...props}
      style={[
        styles.tabListContainer,
        compact && styles.compactContainer,
        { paddingBottom: (compact ? Spacing.two : Spacing.three) + bottom },
      ]}
    >
      <ThemedView type="backgroundElement" style={[styles.innerContainer, compact && styles.compactInner]}>
        {compact ? null : (
          <ThemedText type="smallBold" style={styles.brandText}>
            Gezgin Rotalar
          </ThemedText>
        )}
        {props.children}
      </ThemedView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  slot: { flex: 1 },
  tabListContainer: {
    width: '100%',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
  },
  compactContainer: { paddingHorizontal: Spacing.two },
  innerContainer: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    flexGrow: 1,
    gap: Spacing.two,
    maxWidth: MaxContentWidth,
  },
  compactInner: { paddingHorizontal: Spacing.one, gap: 2 },
  brandText: { marginRight: 'auto' },
  pressed: { opacity: 0.7 },
  compactButton: { flex: 1 },
  tabButtonView: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.pill,
    alignItems: 'center',
  },
  compactButtonView: { paddingHorizontal: Spacing.one, paddingVertical: Spacing.two },
});
