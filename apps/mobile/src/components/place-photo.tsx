import { Image } from 'expo-image';
import type { ImageStyle, StyleProp } from 'react-native';
import { photoThumbnail } from '@/services/photos';
const photos: Record<string, { image: number; credit: string; source: string }> = {
  'İstanbul Boğazı': {
    image: require('../../assets/istanbul/bogaz.jpg'),
    credit: 'Huseyinakbas63 · CC BY 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:Bosphorus_Bridge_%281973%29_in_Istanbul.jpg',
  },
  'Pierre Loti Kahvesi': {
    image: require('../../assets/istanbul/pierre-loti.jpg'),
    credit: 'Croquant · CC BY-SA 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:Istanbul_Caf%C3%A9_Pierre_Loti.jpg',
  },
  Ayasofya: {
    image: require('../../assets/istanbul/ayasofya.jpg'),
    credit: 'Adli Wahid · CC BY-SA 3.0',
    source: 'https://commons.wikimedia.org/wiki/File:Hagia_Sophia_%28228968325%29.jpeg',
  },
  'Galata Kulesi': {
    image: require('../../assets/istanbul/galata.jpg'),
    credit: 'A.Savin, WikiPhoto.Space · Free Art License',
    source: 'https://commons.wikimedia.org/wiki/File:Istanbul_asv2020-02_img48_Galata_Tower.jpg',
  },
  'Sultanahmet Camii': {
    image: require('../../assets/istanbul/cami.jpg'),
    credit: 'Pedro Szekely · CC BY-SA 2.0',
    source: 'https://commons.wikimedia.org/wiki/File:Istanbul_%2834223582516%29_%28cropped%29.jpg',
  },
  'Emirgan Korusu': {
    image: require('../../assets/istanbul/emirgan.jpg'),
    credit: 'Husain007 · CC BY-SA 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:Tulip_Festival_Emirgan_2018.jpg',
  },
  'Gülhane Parkı': {
    image: require('../../assets/istanbul/gulhane.jpg'),
    credit: 'Maurice Flesier · CC BY-SA 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:G%C3%BClhane_Park%2C_Istanbul.jpg',
  },
  'Kız Kulesi': {
    image: require('../../assets/istanbul/kiz.jpg'),
    credit: 'A.Savin, WikiPhoto.Space · Free Art License',
    source: 'https://commons.wikimedia.org/wiki/File:Istanbul_asv2020-02_img53_Maiden%27s_Tower.jpg',
  },
  'Ortaköy Camii': {
    image: require('../../assets/istanbul/ortakoy.jpg'),
    credit: 'A.Savin, WikiPhoto.Space · Free Art License',
    source: 'https://commons.wikimedia.org/wiki/File:Istanbul_asv2020-02_img60_Ortak%C3%B6y_Mosque.jpg',
  },
  'Yerebatan Sarnıcı': {
    image: require('../../assets/istanbul/sarnic.jpg'),
    credit: 'Diego Delso, delso.photo · CC BY-SA 4.0',
    source:
      'https://commons.wikimedia.org/wiki/File:Cisterna_Bas%C3%ADlica%2C_Estambul%2C_Turqu%C3%ADa%2C_2024-09-28%2C_DD_58-60_HDR.jpg',
  },
  'Topkapı Sarayı': {
    image: require('../../assets/istanbul/topkapi.jpg'),
    credit: 'Carlos Delgado · CC BY-SA 3.0',
    source: 'https://commons.wikimedia.org/wiki/File:Topkap%C4%B1_-_01.jpg',
  },
};
export function localPhoto(name: string) {
  const key = name
    .trim()
    .replace(/^Ayasofya (Camii|Camisi|Müzesi)$/i, 'Ayasofya')
    .replace(/^Pierre Loti (Cafe|Tepesi|Kafe)$/i, 'Pierre Loti Kahvesi');
  return Object.hasOwn(photos, key) ? photos[key] : undefined;
}
export function PlacePhoto({
  name,
  url,
  style,
}: {
  name: string;
  url?: string;
  style?: StyleProp<ImageStyle>;
}) {
  const source = url ? { uri: photoThumbnail(url, 1000, 750) } : localPhoto(name)?.image;
  return source ? (
    <Image
      source={source}
      accessibilityLabel={name + ' fotoğrafı'}
      style={style ?? { width: 44, height: 44, borderRadius: 10 }}
      contentFit="cover"
    />
  ) : null;
}
