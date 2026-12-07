import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { SettingsPage, SettingsRow, SettingsSection } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';

function formatDate(value: Date | string | undefined | null) {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * /settings/account — yalnızca kullanıcının kendisinin gördüğü hesap bilgileri.
 * E-posta Firestore'daki herkese açık profilde tutulmaz; Firebase Auth'tan okunur.
 */
export default function AccountInfoScreen() {
  const { user, profile } = useAuth();
  const theme = useTheme();
  const joined = profile?.createdAt?.toDate?.() ?? user?.metadata.creationTime;

  return (
    <SettingsPage title="Hesap bilgileri">
      <View style={styles.note}>
        <Ionicons name="lock-closed-outline" size={16} color={theme.textSecondary} />
        <ThemedText type="small" themeColor="textSecondary" style={styles.noteText}>
          Bu bilgileri yalnızca sen görürsün. Diğer gezginler profilinde yalnızca adını, fotoğrafını,
          hesap türünü, puanını ve rozetlerini görür.
        </ThemedText>
      </View>

      <SettingsSection title="Giriş">
        <SettingsRow icon="mail-outline" label="E-posta" value={user?.email ?? '—'} />
        <SettingsRow
          icon={user?.emailVerified ? 'checkmark-circle-outline' : 'alert-circle-outline'}
          label="E-posta doğrulaması"
          value={user?.emailVerified ? 'Doğrulandı' : 'Doğrulanmadı'}
        />
        <SettingsRow icon="time-outline" label="Son giriş" value={formatDate(user?.metadata.lastSignInTime)} />
      </SettingsSection>

      <SettingsSection title="Profil">
        <SettingsRow icon="person-outline" label="Görünen ad" value={profile?.displayName ?? '—'} />
        <SettingsRow
          icon="people-outline"
          label="Hesap türü"
          value={profile?.accountType === 'couple' ? 'Çift hesabı' : 'Arkadaş hesabı'}
        />
        <SettingsRow icon="calendar-outline" label="Katılma tarihi" value={formatDate(joined)} />
      </SettingsSection>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', gap: Spacing.two, padding: Spacing.three },
  noteText: { flex: 1 },
});
