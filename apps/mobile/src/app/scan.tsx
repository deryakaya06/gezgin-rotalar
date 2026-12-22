import { useRef, useState, type ReactNode } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { parseLocationQr } from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BackButton } from '@/components/ui/back-button';
import { Button } from '@/components/ui/button';
import { ContentColumn, OnPhoto, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Yanlış kod okunduktan sonra tekrar okumaya başlamadan önceki bekleme. */
const RETRY_MS = 2000;

/**
 * /scan — mekanın girişindeki QR kodunu okutup hızlı check-in. Kod mekan sayfasını
 * check-in formu açık olarak açar (bkz. packages/shared/src/qr.ts).
 */
export default function ScanScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [hint, setHint] = useState('');
  // Kamera aynı kodu saniyede birkaç kez bildirir; yalnızca ilki işlenir.
  const handled = useRef(false);

  function onScanned({ data }: BarcodeScanningResult) {
    if (handled.current) return;
    handled.current = true;
    const locationId = parseLocationQr(data);
    if (locationId) {
      router.replace({ pathname: '/location/[id]', params: { id: locationId, checkin: '1' } });
      return;
    }
    setHint('Bu bir Gezgin Rotalar mekan kodu değil.');
    setTimeout(() => {
      handled.current = false;
      setHint('');
    }, RETRY_MS);
  }

  if (Platform.OS === 'web') {
    return (
      <Message title="QR ile check-in" body="QR kodu okutmak için uygulamayı telefonda aç." />
    );
  }

  if (!permission) {
    return <Message title="QR ile check-in" body="Kamera hazırlanıyor..." />;
  }

  if (!permission.granted) {
    return (
      <Message
        title="Kamera izni gerekli"
        body="Mekanın girişindeki QR kodunu okutabilmek için kameraya erişmemiz gerekiyor. Fotoğraf çekilmez, görüntü kaydedilmez."
      >
        {permission.canAskAgain ? (
          <Button title="İzin ver" onPress={requestPermission} />
        ) : (
          <Button title="Ayarları aç" variant="outline" onPress={() => Linking.openSettings()} />
        )}
      </Message>
    );
  }

  return (
    <View style={styles.cameraContainer}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={onScanned}
      />
      <SafeAreaView style={styles.overlay}>
        <BackButton />
        <View style={styles.center}>
          <View style={[styles.frame, { borderColor: theme.cta }]} />
          <ThemedText type="defaultSemiBold" style={styles.onCamera}>
            Mekanın QR kodunu çerçeveye getir
          </ThemedText>
          {hint ? (
            <View style={[styles.hint, { backgroundColor: theme.danger }]}>
              <ThemedText type="small" style={styles.onCamera}>
                {hint}
              </ThemedText>
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    </View>
  );
}

function Message({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.message}>
        <BackButton />
        <ThemedText type="subtitle">{title}</ThemedText>
        <ThemedText themeColor="textSecondary">{body}</ThemedText>
        {children}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  message: { ...ContentColumn, flex: 1, padding: Spacing.four, gap: Spacing.three },
  cameraContainer: { flex: 1 },
  overlay: { flex: 1, padding: Spacing.four },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three },
  frame: { width: 240, height: 240, borderWidth: 3, borderRadius: Radius.large },
  onCamera: { color: OnPhoto.text, textAlign: 'center' },
  hint: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderRadius: Radius.medium },
});
