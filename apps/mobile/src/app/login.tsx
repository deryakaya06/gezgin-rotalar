import { useState } from 'react';
import {
  useWindowDimensions,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { useRouter } from 'expo-router';
import type { AccountType } from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { TextField } from '@/components/ui/text-field';
import { Brand, ThemeSwitch, panorama } from '@/components/brand';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { auth } from '@/firebase';
import { useTheme } from '@/hooks/use-theme';
import { createUserProfile } from '@/services/users';

const AUTH_ERRORS: Record<string, string> = {
  'auth/invalid-email': 'Geçerli bir email adresi gir.',
  'auth/email-already-in-use': 'Bu email ile zaten bir hesap var. Giriş yapmayı dene.',
  'auth/weak-password': 'Şifre en az 6 karakter olmalı.',
  'auth/invalid-credential': 'E-posta veya şifre hatalı.',
  'auth/too-many-requests': 'Çok fazla deneme yapıldı. Biraz sonra tekrar dene.',
  'auth/network-request-failed': 'İnternet bağlantını kontrol et.',
};

function authErrorMessage(error: { code?: string; message: string }) {
  return AUTH_ERRORS[error.code ?? ''] ?? 'Bir hata oluştu: ' + error.message;
}

export default function LoginScreen() {
  const { width } = useWindowDimensions();
  const wide = width >= 880;
  const [visible, show] = useState(false);
  const router = useRouter();
  const theme = useTheme();
  const [mode, setMode] = useState<'register' | 'login'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [accountType, setAccountType] = useState<AccountType>('couple');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function handleSubmit() {
    if (!email || !password) {
      setMessage('E-posta ve şifre boş bırakılamaz.');
      return;
    }

    setMessage('');

    if (mode === 'register') {
      const name = displayName.trim();
      if (name.length < 2) {
        setMessage('Görünen ad en az 2 karakter olmalı.');
        return;
      }

      setSubmitting(true);
      createUserWithEmailAndPassword(auth, email.trim(), password)
        .then((userCredential) => {
          const write = () => createUserProfile(userCredential.user.uid, { displayName: name, accountType });
          // Ağ anlık kesildiyse bir kez daha denenir; yine olmazsa context/auth eksik profili onarır.
          return write().catch(() => write());
        })
        .then(() => {
          router.replace('/welcome');
        })
        .catch((error) => {
          setMessage(authErrorMessage(error));
        })
        .finally(() => {
          setSubmitting(false);
        });
    } else {
      // Yönlendirmeyi _layout'taki Stack.Protected yapar.
      setSubmitting(true);
      signInWithEmailAndPassword(auth, email.trim(), password)
        .catch((error) => {
          setMessage(authErrorMessage(error));
        })
        .finally(() => {
          setSubmitting(false);
        });
    }
  }

  function toggleMode() {
    setMode(mode === 'register' ? 'login' : 'register');
    setMessage('');
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.keyboard}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[styles.content, { maxWidth: wide ? 1140 : 600 }]}
            keyboardShouldPersistTaps="handled"
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: wide ? 30 : 16,
              }}
            >
              <Brand />
              <ThemeSwitch label={wide} />
            </View>
            <View
              style={{
                backgroundColor: theme.surface,
                flexDirection: wide ? 'row' : 'column',
                borderRadius: 30,
                overflow: 'hidden',
                boxShadow: '0px 12px 44px rgba(15,42,104,0.09)',
              }}
            >
              <View
                style={{
                  flex: wide ? 1 : undefined,
                  height: wide ? undefined : Math.min(270, width * 0.51),
                  minHeight: wide ? 560 : 0,
                  overflow: 'hidden',
                }}
              >
                <Image
                  source={panorama}
                  accessibilityLabel="İstanbul Boğazı · Huseyinakbas63 · CC BY 4.0"
                  style={{ ...StyleSheet.absoluteFill, width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
                <LinearGradient
                  colors={['transparent', 'rgba(3,16,61,.92)']}
                  style={{ ...StyleSheet.absoluteFill, top: '45%' }}
                />
                <View
                  style={{
                    position: 'absolute',
                    bottom: wide ? 36 : 16,
                    left: wide ? 36 : 18,
                    right: 16,
                    gap: 9,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="location" size={17} color="#FFCC74" />
                    <ThemedText type="smallBold" style={{ color: 'white' }}>
                      İstanbul Boğazı
                    </ThemedText>
                  </View>
                  {wide && (
                    <ThemedText type="title" style={{ color: 'white', fontSize: 40, lineHeight: 46 }}>
                      Birlikte yola çık.
                    </ThemedText>
                  )}
                </View>
              </View>
              <View
                style={{
                  width: wide ? '46%' : '100%',
                  padding: wide ? 48 : 22,
                  justifyContent: 'center',
                  gap: 15,
                }}
              >
                <View style={{ gap: 5, marginBottom: 6 }}>
                  <ThemedText type="subtitle">
                    {mode === 'login' ? 'Tekrar hoş geldin' : 'Hesabını oluştur'}
                  </ThemedText>
                  <ThemedText themeColor="textSecondary" type="small">
                    {mode === 'login'
                      ? 'Rotalarına ve gezi planlarına kaldığın yerden devam et.'
                      : 'Arkadaşlarınla veya partnerinle yeni rotalar keşfet.'}
                  </ThemedText>
                </View>
                {mode === 'register' && (
                  <TextField
                    placeholder="Görünen ad"
                    accessibilityLabel="Görünen ad"
                    value={displayName}
                    onChangeText={setDisplayName}
                    maxLength={40}
                    textContentType="nickname"
                  />
                )}

                <View style={{ gap: 6 }}>
                  <ThemedText type="smallBold">E-posta</ThemedText>
                  <TextField
                    placeholder="ornek@mail.com"
                    accessibilityLabel="E-posta"
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    autoComplete="email"
                    keyboardType="email-address"
                    textContentType="emailAddress"
                  />
                </View>
                <View style={{ gap: 6 }}>
                  <ThemedText type="smallBold">Şifre</ThemedText>
                  <View>
                    <TextField
                      style={{ paddingRight: 50 }}
                      accessibilityLabel="Şifre"
                      placeholder={mode === 'login' ? 'Şifreni gir' : 'En az 6 karakter'}
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={!visible}
                      textContentType={mode === 'register' ? 'newPassword' : 'password'}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={visible ? 'Şifreyi gizle' : 'Şifreyi göster'}
                      onPress={() => show(!visible)}
                      style={{
                        position: 'absolute',
                        right: 0,
                        width: 46,
                        top: 0,
                        bottom: 0,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Ionicons
                        name={visible ? 'eye-off-outline' : 'eye-outline'}
                        color={theme.textSecondary}
                        size={21}
                      />
                    </Pressable>
                  </View>
                </View>

                {mode === 'register' && (
                  <View style={styles.typeRow}>
                    <Chip
                      label="Çift"
                      selected={accountType === 'couple'}
                      onPress={() => setAccountType('couple')}
                    />
                    <Chip
                      label="Arkadaşlar"
                      selected={accountType === 'friends'}
                      onPress={() => setAccountType('friends')}
                    />
                  </View>
                )}

                <Button
                  title={submitting ? 'Bekleyin...' : mode === 'register' ? 'Kayıt Ol' : 'Giriş Yap'}
                  onPress={handleSubmit}
                  disabled={submitting}
                />

                <Pressable onPress={toggleMode} hitSlop={8}>
                  <ThemedText type="smallBold" themeColor="primary" style={styles.switchText}>
                    {mode === 'register' ? 'Zaten hesabın var mı? Giriş yap' : 'Hesabın yok mu? Kayıt ol'}
                  </ThemedText>
                </Pressable>

                {message ? (
                  <ThemedText type="small" style={[styles.message, { color: theme.danger }]}>
                    {message}
                  </ThemedText>
                ) : null}
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  keyboard: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 16,
    width: '100%',
    maxWidth: 1140,
    alignSelf: 'center',
  },
  typeRow: { flexDirection: 'row', gap: 10 },
  switchText: { textAlign: 'center', paddingVertical: 4 },
  message: { textAlign: 'center' },
});
