import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { MAX_VOICE_NOTE_SECONDS } from '@repo/shared';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatSeconds, type RecordedVoiceNote } from '@/services/voice-notes';

const clampSeconds = (seconds: number) => Math.min(MAX_VOICE_NOTE_SECONDS, Math.max(1, Math.round(seconds)));

/**
 * Check-in formundaki sesli not: dokun-kaydet-durdur. En fazla MAX_VOICE_NOTE_SECONDS saniye;
 * süre dolunca kayıt kendiliğinden biter. Kaydedilen not dinlenip silinebilir.
 */
export function VoiceNoteRecorder({
  value,
  onChange,
  disabled,
}: {
  value: RecordedVoiceNote | null;
  onChange: (note: RecordedVoiceNote | null) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  // Elle durdurulduysa süre durdurmadan hemen önce okunur; yoksa süre dolmuştur.
  const stoppedAt = useRef<number | null>(null);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY, (status) => {
    if (!status.isFinished) return;
    setRecording(false);
    setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    if (status.hasError || !status.url) {
      setError('Kayıt tamamlanamadı' + (status.error ? `: ${status.error}` : '.'));
      return;
    }
    onChange({ uri: status.url, seconds: clampSeconds(stoppedAt.current ?? MAX_VOICE_NOTE_SECONDS) });
  });
  const state = useAudioRecorderState(recorder, 250);

  async function start() {
    setError('');
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      setError('Sesli not için mikrofon izni gerekiyor. Ayarlardan izin verebilirsin.');
      return;
    }
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      stoppedAt.current = null;
      recorder.record({ forDuration: MAX_VOICE_NOTE_SECONDS });
      setRecording(true);
    } catch (e) {
      setError('Kayıt başlatılamadı: ' + (e as Error).message);
    }
  }

  async function stop() {
    stoppedAt.current = recorder.getStatus().durationMillis / 1000;
    try {
      await recorder.stop();
    } catch (e) {
      setRecording(false);
      setError('Kayıt durdurulamadı: ' + (e as Error).message);
    }
  }

  if (value && !recording) {
    return (
      <View style={styles.row}>
        <VoiceNotePlayer url={value.uri} seconds={value.seconds} />
        <Pressable
          onPress={() => onChange(null)}
          disabled={disabled}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Sesli notu sil"
        >
          <Ionicons name="trash-outline" size={20} color={theme.textSecondary} />
        </Pressable>
      </View>
    );
  }

  const elapsed = state.durationMillis / 1000;
  return (
    <View style={styles.container}>
      <Pressable
        onPress={recording ? stop : start}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={recording ? 'Kaydı durdur' : 'Sesli not kaydet'}
        style={({ pressed }) => [
          styles.pill,
          { backgroundColor: recording ? theme.highlightSoft : theme.backgroundElement },
          (pressed || disabled) && styles.dimmed,
        ]}
      >
        <Ionicons name={recording ? 'stop-circle' : 'mic-outline'} size={20} color={recording ? theme.danger : theme.text} />
        <ThemedText type="smallBold" style={recording ? { color: theme.danger } : undefined}>
          {recording
            ? `Kaydediliyor ${formatSeconds(elapsed)} / ${formatSeconds(MAX_VOICE_NOTE_SECONDS)}`
            : 'Sesli not ekle'}
        </ThemedText>
      </Pressable>
      {error ? <ThemedText type="caption" style={{ color: theme.danger }}>{error}</ThemedText> : null}
    </View>
  );
}

/**
 * Sesli notu oynatma düğmesi. Akışta çok sayıda not olabileceği için oynatıcı ancak
 * ilk dokunuşta oluşturulur.
 */
export function VoiceNotePlayer({ url, seconds }: { url: string; seconds: number }) {
  const theme = useTheme();
  const [active, setActive] = useState(false);

  if (active) return <ActivePlayer url={url} seconds={seconds} />;
  return (
    <Pressable
      onPress={() => setActive(true)}
      accessibilityRole="button"
      accessibilityLabel={`Sesli notu dinle, ${seconds} saniye`}
      style={({ pressed }) => [styles.pill, { backgroundColor: theme.primarySoft }, pressed && styles.dimmed]}
    >
      <Ionicons name="play" size={18} color={theme.primary} />
      <ThemedText type="smallBold" style={{ color: theme.primary }}>
        Sesli not · {formatSeconds(seconds)}
      </ThemedText>
    </Pressable>
  );
}

function ActivePlayer({ url, seconds }: { url: string; seconds: number }) {
  const theme = useTheme();
  const player = useAudioPlayer(url);
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    // Telefon sessizdeyken de (iOS) duyulsun; ilk dokunuşta hemen çalar.
    setAudioModeAsync({ playsInSilentMode: true })
      .catch(() => {})
      .finally(() => player.play());
  }, [player]);

  useEffect(() => {
    if (status.didJustFinish) player.seekTo(0);
  }, [status.didJustFinish, player]);

  const total = status.duration || seconds;
  return (
    <Pressable
      onPress={() => (status.playing ? player.pause() : player.play())}
      accessibilityRole="button"
      accessibilityLabel={status.playing ? 'Sesli notu duraklat' : 'Sesli notu dinle'}
      style={({ pressed }) => [styles.pill, { backgroundColor: theme.primarySoft }, pressed && styles.dimmed]}
    >
      <Ionicons name={status.playing ? 'pause' : 'play'} size={18} color={theme.primary} />
      <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
        <View
          style={[
            styles.fill,
            { width: `${total ? Math.min(100, (status.currentTime / total) * 100) : 0}%`, backgroundColor: theme.primary },
          ]}
        />
      </View>
      <ThemedText type="smallBold" style={{ color: theme.primary }}>
        {formatSeconds(status.playing || status.currentTime > 0 ? status.currentTime : total)}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.pill,
  },
  dimmed: { opacity: 0.6 },
  track: { width: 90, height: 4, borderRadius: Radius.pill, overflow: 'hidden' },
  fill: { height: '100%' },
});
