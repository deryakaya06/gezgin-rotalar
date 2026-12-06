import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { suggestUsers, type RecommenderModel, type UserProfile, type WithId } from '@repo/shared';

import { Avatar } from '@/components/avatar';
import { FollowButton } from '@/components/follow-button';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Spacing } from '@/constants/theme';
import { fetchUsers } from '@/services/users';

const SUGGESTION_COUNT = 8;

/**
 * "Tanıyor olabileceğin gezginler": öneri modelindeki kullanıcı-kullanıcı benzerliğine göre
 * (aynı mekanlar + benzer zevk). Takip edilenler, engellenenler ve kullanıcının kendisi çıkarılır.
 */
export function SuggestedTravelers({
  model,
  userId,
  exclude,
}: {
  model: RecommenderModel;
  userId: string;
  exclude: ReadonlySet<string>;
}) {
  const router = useRouter();
  // Takip edince liste anında daralmasın (düğme "Takip Ediliyor" olarak kalsın) diye
  // öneriler ilk hesaplandıkları haliyle tutulur.
  const [frozenExclude] = useState(exclude);
  const suggestions = useMemo(
    () => suggestUsers(model, userId, { exclude: frozenExclude, limit: SUGGESTION_COUNT }),
    [model, userId, frozenExclude]
  );
  const [profiles, setProfiles] = useState<Record<string, WithId<UserProfile>>>({});

  const ids = suggestions.map((s) => s.id).join(',');
  useEffect(() => {
    if (!ids) return;
    let cancelled = false;
    fetchUsers(ids.split(','))
      .then((users) => {
        if (!cancelled) setProfiles(Object.fromEntries(users.map((u) => [u.id, u])));
      })
      .catch((e: Error) => console.log('Önerilen gezginler yüklenemedi:', e.message));
    return () => {
      cancelled = true;
    };
  }, [ids]);

  const visible = suggestions.filter((s) => profiles[s.id]);
  if (visible.length === 0) return null;

  return (
    <View style={styles.section}>
      <ThemedText type="smallBold">Tanıyor olabileceğin gezginler</ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {visible.map((suggestion) => {
          const profile = profiles[suggestion.id];
          return (
            <Card key={suggestion.id} style={styles.card}>
              <Pressable
                style={styles.person}
                accessibilityRole="button"
                accessibilityLabel={`${profile.displayName} profilini aç`}
                onPress={() => router.push({ pathname: '/user/[id]', params: { id: suggestion.id } })}
              >
                <Avatar photoUrl={profile.photoUrl} accountType={profile.accountType} size={52} />
                <ThemedText type="smallBold" numberOfLines={1}>
                  {profile.displayName}
                </ThemedText>
                <ThemedText type="caption" themeColor="textSecondary" numberOfLines={1}>
                  {suggestion.reason}
                </ThemedText>
                <ThemedText type="caption" themeColor="textSecondary">
                  Benzerlik %{Math.round(suggestion.score * 100)}
                </ThemedText>
              </Pressable>
              <FollowButton userId={suggestion.id} />
            </Card>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.two, marginBottom: Spacing.three },
  row: { gap: Spacing.three, paddingVertical: Spacing.one, paddingRight: Spacing.four },
  card: { width: 150, alignItems: 'center', gap: Spacing.two },
  person: { alignItems: 'center', gap: 2, alignSelf: 'stretch' },
});
