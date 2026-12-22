import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { MAX_CLOSE_FRIENDS, searchKey, type UserProfile, type WithId } from '@repo/shared';

import { Avatar } from '@/components/avatar';
import { SettingsPage } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { TextField } from '@/components/ui/text-field';
import { Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import { addCloseFriend, removeCloseFriend, subscribeCloseFriends } from '@/services/close-friends';
import { fetchFollowList } from '@/services/users';

/**
 * Ayarlar > Yakın Arkadaşlar: takip edilen kişilerden liste seçilir. Gizli check-in'leri
 * yalnızca bu kişiler görür ve her check-in'de "X mekanında check-in yaptı" bildirimi alırlar.
 */
export default function CloseFriendsScreen() {
  const { user } = useAuth();
  const theme = useTheme();
  const uid = user?.uid;
  const [following, setFollowing] = useState<WithId<UserProfile>[] | null>(null);
  const [closeIds, setCloseIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!uid) return;
    fetchFollowList(uid, 'following')
      .then(setFollowing)
      .catch((e: Error) => setError('Takip ettiklerin yüklenemedi: ' + e.message));
    return subscribeCloseFriends(uid, setCloseIds, (e) => setError('Liste yüklenemedi: ' + e.message));
  }, [uid]);

  async function toggle(personId: string) {
    if (!uid || busyId) return;
    const isClose = closeIds.includes(personId);
    if (!isClose && closeIds.length >= MAX_CLOSE_FRIENDS) {
      setError(`Listeye en fazla ${MAX_CLOSE_FRIENDS} kişi ekleyebilirsin.`);
      return;
    }
    setBusyId(personId);
    setError('');
    try {
      await (isClose ? removeCloseFriend(uid, personId) : addCloseFriend(uid, personId));
    } catch (e) {
      setError('Liste güncellenemedi: ' + (e as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const query = searchKey(filter);
  // Listedekiler önce; sonra ada göre.
  const people = (following ?? [])
    .filter((person) => !query || searchKey(person.displayName).includes(query))
    .sort(
      (a, b) =>
        Number(closeIds.includes(b.id)) - Number(closeIds.includes(a.id)) ||
        a.displayName.localeCompare(b.displayName, 'tr')
    );

  return (
    <SettingsPage title="Yakın Arkadaşlar">
      <View style={styles.content}>
        <View style={[styles.intro, { backgroundColor: theme.highlightSoft }]}>
          <Ionicons name="star" size={18} color={theme.highlight} />
          <ThemedText type="small" style={styles.introText}>
            Check-in yaparken &quot;Yakın Arkadaşlar&quot;ı seçersen paylaşımı yalnızca bu listedekiler görür.
            Listedekiler her check-in&apos;inde bildirim alır. Listeni kimse göremez; listeden çıkardığın kişi eski
            gizli paylaşımlarını da göremez.
          </ThemedText>
        </View>

        <ThemedText type="smallBold" themeColor="textSecondary">
          {closeIds.length}/{MAX_CLOSE_FRIENDS} kişi
        </ThemedText>
        {error ? <ThemedText type="small" style={{ color: theme.danger }}>{error}</ThemedText> : null}

        {following && following.length > 8 ? (
          <TextField placeholder="Ara" value={filter} onChangeText={setFilter} autoCapitalize="none" />
        ) : null}

        {people.map((person) => {
          const selected = closeIds.includes(person.id);
          return (
            <Pressable
              key={person.id}
              onPress={() => toggle(person.id)}
              disabled={busyId !== null}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: selected, busy: busyId === person.id }}
              accessibilityLabel={`${person.displayName}, Yakın Arkadaşlar`}
              style={({ pressed }) => [
                styles.row,
                { borderColor: theme.border, backgroundColor: theme.surface },
                pressed && styles.pressed,
              ]}
            >
              <Avatar photoUrl={person.photoUrl} accountType={person.accountType} size={40} />
              <ThemedText type="defaultSemiBold" numberOfLines={1} style={styles.name}>
                {person.displayName}
              </ThemedText>
              <View
                style={[
                  styles.check,
                  selected
                    ? { backgroundColor: theme.cta, borderColor: theme.cta }
                    : { borderColor: theme.placeholder },
                ]}
              >
                {selected ? <Ionicons name="star" size={14} color={theme.onCta} /> : null}
              </View>
            </Pressable>
          );
        })}

        {following === null ? (
          <ThemedText themeColor="textSecondary" style={styles.empty}>
            Yükleniyor...
          </ThemedText>
        ) : following.length === 0 ? (
          <ThemedText themeColor="textSecondary" style={styles.empty}>
            Listeye yalnızca takip ettiğin kişileri ekleyebilirsin. Önce birkaç gezgini takip et.
          </ThemedText>
        ) : null}
      </View>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.three, gap: Spacing.two },
  intro: { flexDirection: 'row', gap: Spacing.two, padding: Spacing.three, borderRadius: Radius.medium },
  introText: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.medium,
  },
  pressed: { opacity: 0.7 },
  name: { flex: 1 },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { textAlign: 'center', marginTop: Spacing.four },
});
