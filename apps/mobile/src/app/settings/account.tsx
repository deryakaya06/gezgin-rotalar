import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';

import { SettingsPage, SettingsRow, SettingsSection } from '@/components/settings-ui';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/text-field';
import { Spacing } from '@/constants/theme';
import { useAuth } from '@/context/auth';
import { useTheme } from '@/hooks/use-theme';
import { DELETION_STEPS, deleteAccount, type DeletionStep } from '@/services/account';
import { confirmAction } from '@/utils/confirm';

function formatDate(value: Date | string | undefined | null) {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Firebase hata kodlarını kullanıcıya anlaşılır Türkçe mesaja çevirir. */
function authErrorMessage(error: unknown) {
  const code = (error as { code?: string }).code ?? '';
  if (code.includes('wrong-password') || code.includes('invalid-credential')) return 'Mevcut şifren hatalı.';
  if (code.includes('invalid-email')) return 'Geçerli bir e-posta adresi yaz.';
  if (code.includes('email-already-in-use')) return 'Bu e-posta başka bir hesapta kullanılıyor.';
  if (code.includes('too-many-requests')) return 'Çok fazla deneme yapıldı. Biraz bekleyip tekrar dene.';
  if (code.includes('requires-recent-login')) return 'Güvenlik için çıkış yapıp yeniden giriş yapman gerekiyor.';
  return 'İşlem yapılamadı: ' + (error as Error).message;
}

/**
 * /settings/account — yalnızca kullanıcının kendisinin gördüğü hesap bilgileri.
 * E-posta Firestore'daki herkese açık profilde tutulmaz; Firebase Auth'tan okunur.
 * E-posta değişikliği Firebase'in doğrulama bağlantısıyla yapılır: yeni adres,
 * gelen bağlantıya tıklanmadan hesaba yazılmaz.
 */
export default function AccountInfoScreen() {
  const { user, profile } = useAuth();
  const router = useRouter();
  const joined = profile?.createdAt?.toDate?.() ?? user?.metadata.creationTime;

  return (
    <SettingsPage title="Hesap bilgileri">
      <PrivateNote />

      <SettingsSection title="Profil">
        <SettingsRow
          icon="person-outline"
          label="Görünen ad"
          value={profile?.displayName ?? '—'}
          onPress={() => router.push('/settings/edit-profile')}
        />
        <SettingsRow
          icon="people-outline"
          label="Hesap türü"
          value={profile?.accountType === 'couple' ? 'Çift hesabı' : 'Arkadaş hesabı'}
          onPress={() => router.push('/settings/edit-profile')}
        />
        <SettingsRow icon="calendar-outline" label="Katılma tarihi" value={formatDate(joined)} />
        <SettingsRow icon="time-outline" label="Son giriş" value={formatDate(user?.metadata.lastSignInTime)} />
      </SettingsSection>

      {user ? <EmailSection user={user} /> : null}
      {user ? <DeleteAccountSection user={user} /> : null}
    </SettingsPage>
  );
}

function PrivateNote() {
  const theme = useTheme();
  return (
    <View style={styles.note}>
      <Ionicons name="lock-closed-outline" size={16} color={theme.textSecondary} />
      <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
        Bu bilgileri yalnızca sen görürsün. Diğer gezginler profilinde yalnızca adını, fotoğrafını, hesap türünü,
        puanını ve rozetlerini görür.
      </ThemedText>
    </View>
  );
}

function EmailSection({ user }: { user: User }) {
  const theme = useTheme();
  // user.reload() aynı nesneyi yerinde günceller; ekranı yenilemek için sayaç tutulur.
  const [, setRefresh] = useState(0);
  const [editing, setEditing] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();

  async function run(task: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    setMessage(undefined);
    try {
      setMessage({ text: await task() });
    } catch (e) {
      setMessage({ text: authErrorMessage(e), error: true });
    } finally {
      setBusy(false);
    }
  }

  const sendVerification = () =>
    run(async () => {
      await sendEmailVerification(user);
      return `Doğrulama bağlantısı ${user.email} adresine gönderildi. Bağlantıya tıkladıktan sonra "Durumu yenile"ye bas.`;
    });

  const refreshStatus = () =>
    run(async () => {
      await user.reload();
      setRefresh((n) => n + 1);
      return user.emailVerified ? 'E-postan doğrulandı.' : 'Henüz doğrulanmamış görünüyor. Gelen kutunu ve spam klasörünü kontrol et.';
    });

  const changeEmail = () =>
    run(async () => {
      const target = newEmail.trim().toLowerCase();
      if (!user.email) throw new Error('Bu hesapta e-posta yok.');
      if (target === user.email.toLowerCase()) throw new Error('Yeni adres mevcut adresinle aynı.');
      // E-posta değiştirmek hassas bir işlem: önce mevcut şifreyle kimlik doğrulanır.
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
      await verifyBeforeUpdateEmail(user, target);
      setEditing(false);
      setPassword('');
      setNewEmail('');
      return `${target} adresine bir doğrulama bağlantısı gönderdik. Bağlantıya tıkladığında e-postan değişir ve yeni adresinle yeniden giriş yapman gerekir. Eski adresine de bilgilendirme gider.`;
    });

  return (
    <>
      <SettingsSection title="E-posta">
        <SettingsRow icon="mail-outline" label="E-posta" value={user.email ?? '—'} />
        <SettingsRow
          icon={user.emailVerified ? 'checkmark-circle-outline' : 'alert-circle-outline'}
          label="Doğrulama"
          value={user.emailVerified ? 'Doğrulandı' : 'Doğrulanmadı'}
        />
        {!user.emailVerified ? (
          <>
            <SettingsRow icon="paper-plane-outline" label="Doğrulama e-postası gönder" onPress={sendVerification} />
            <SettingsRow icon="refresh-outline" label="Durumu yenile" onPress={refreshStatus} />
          </>
        ) : null}
        <SettingsRow
          icon="create-outline"
          label={editing ? 'E-posta değiştirmeyi kapat' : 'E-postayı değiştir'}
          onPress={() => {
            setEditing((v) => !v);
            setMessage(undefined);
          }}
        />
      </SettingsSection>

      {editing ? (
        <View style={styles.form}>
          <View style={styles.field}>
            <ThemedText type="caption" themeColor="textSecondary">Yeni e-posta</ThemedText>
            <TextField
              value={newEmail}
              onChangeText={setNewEmail}
              placeholder="ornek@mail.com"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
            />
          </View>
          <View style={styles.field}>
            <ThemedText type="caption" themeColor="textSecondary">Mevcut şifren</ThemedText>
            <TextField
              value={password}
              onChangeText={setPassword}
              placeholder="Kimliğini doğrulamak için"
              secureTextEntry
              autoComplete="current-password"
            />
          </View>
          <Button
            title={busy ? 'Gönderiliyor...' : 'Doğrulama bağlantısı gönder'}
            disabled={busy || !newEmail.includes('@') || password.length < 6}
            onPress={changeEmail}
          />
        </View>
      ) : null}

      {message ? (
        <ThemedText type="small" style={[styles.message, message.error && { color: theme.danger }]}>
          {message.text}
        </ThemedText>
      ) : null}
    </>
  );
}

/**
 * Hesabı ve kişiye ait verileri kalıcı olarak siler (mağazaların hesap silme şartı).
 * Şifreyle doğrulanır, ayrıca onay sorulur; ilerleme adım adım gösterilir.
 */
function DeleteAccountSection({ user }: { user: User }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<DeletionStep | null>(null);
  const [error, setError] = useState('');

  async function confirmAndDelete() {
    const ok = await confirmAction(
      'Hesabın kalıcı olarak silinsin mi?',
      'Check-in’lerin, fotoğrafların, yorumların, planların, takip ilişkilerin ve rozetlerin silinir. Bu işlem geri alınamaz.',
      'Hesabı Sil'
    );
    if (!ok) return;
    setError('');
    try {
      await deleteAccount(user, password, setStep);
      // Oturum kapanınca uygulama giriş ekranına kendiliğinden döner.
    } catch (e) {
      setStep(null);
      setError(
        authErrorMessage(e) +
          ' Hesabın yarıda kaldıysa tekrar denemen güvenli; kaldığı yerden devam eder.'
      );
    }
  }

  return (
    <>
      <SettingsSection title="Hesabı sil">
        <SettingsRow
          icon="trash-outline"
          label={open ? 'Vazgeç' : 'Hesabımı ve verilerimi sil'}
          onPress={() => {
            setOpen((v) => !v);
            setError('');
          }}
        />
      </SettingsSection>
      {open ? (
        <View style={styles.form}>
          <ThemedText type="small" themeColor="textSecondary">
            Hesabın silinince profilin, check-in’lerin ve fotoğrafların, yorumların, gezi planların ve sohbet
            mesajların, takip ilişkilerin, rozetlerin ve bildirimlerin kalıcı olarak silinir. Şikâyet kayıtları ve
            mekan önerileri moderasyon için saklanır.
          </ThemedText>
          <View style={styles.field}>
            <ThemedText type="caption" themeColor="textSecondary">Şifren</ThemedText>
            <TextField
              value={password}
              onChangeText={setPassword}
              placeholder="Onaylamak için şifreni yaz"
              secureTextEntry
              autoComplete="current-password"
              editable={!step}
            />
          </View>
          {step ? (
            <ThemedText type="small">{DELETION_STEPS[step]}...</ThemedText>
          ) : (
            <Button title="Hesabımı Kalıcı Olarak Sil" disabled={password.length < 6} onPress={confirmAndDelete} />
          )}
          {error ? <ThemedText type="small" style={{ color: theme.danger }}>{error}</ThemedText> : null}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', gap: Spacing.two, padding: Spacing.three },
  flex: { flex: 1 },
  form: { padding: Spacing.three, gap: Spacing.three },
  field: { gap: Spacing.one },
  message: { paddingHorizontal: Spacing.three, paddingBottom: Spacing.three },
});
