import { File } from 'expo-file-system';
import { CLOUDINARY } from '@repo/shared';

import { isPhotoUploadConfigured } from '@/services/photos';

export type RecordedVoiceNote = { uri: string; seconds: number };

/**
 * Kaydedilen sesli notu (m4a) Cloudinary'ye yükler ve herkese açık adresini döndürür.
 * Cloudinary sesi "video" kaynağı olarak saklar. Fotoğraflardaki gibi dosya JSON içinde
 * data URI olarak gönderilir (Expo'nun fetch'i FormData dosya nesnesini desteklemiyor).
 */
export async function uploadVoiceNote(note: RecordedVoiceNote): Promise<string> {
  if (!isPhotoUploadConfigured) throw new Error('Yükleme henüz ayarlanmadı (CLOUDINARY).');
  let base64: string;
  try {
    base64 = await new File(note.uri).base64();
  } catch (error) {
    throw new Error('Ses kaydı okunamadı (' + (error as Error).message + ')');
  }
  let response: Response;
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY.cloudName}/video/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        file: `data:audio/mp4;base64,${base64}`,
        upload_preset: CLOUDINARY.uploadPreset,
      }),
    });
  } catch (error) {
    throw new Error('Sunucuya ulaşılamadı (' + (error as Error).message + ')');
  }
  const text = await response.text();
  if (!response.ok) {
    let message = text.slice(0, 200);
    try {
      message = JSON.parse(text)?.error?.message ?? message;
    } catch {}
    throw new Error(`Cloudinary ${response.status}: ${message}`);
  }
  return JSON.parse(text).secure_url as string;
}

/** 0:07 biçiminde süre. */
export function formatSeconds(total: number) {
  const seconds = Math.max(0, Math.round(total));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
