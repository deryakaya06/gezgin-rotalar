import { StyleSheet, View } from 'react-native';

import { SettingsPage, SettingsRow, SettingsSection } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

export default function PrivacyScreen() {
  return (
    <SettingsPage title="Gizlilik">
      <SettingsSection title="Kimler görebilir">
        <SettingsRow icon="person-outline" label="Profilin" value="Tüm üyeler" />
        <SettingsRow icon="images-outline" label="Paylaşımların" value="Tüm üyeler" />
        <SettingsRow icon="calendar-outline" label="Gezi planların" value="Yalnızca sen" />
        <SettingsRow icon="mail-outline" label="E-posta adresin" value="Yalnızca sen" />
      </SettingsSection>
      <View style={styles.note}>
        <ThemedText type="small" themeColor="textSecondary">
          Engellediğin kişileri Ayarlar &gt; Engellenenler bölümünden yönetebilirsin.
        </ThemedText>
      </View>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  note: { padding: Spacing.three },
});
