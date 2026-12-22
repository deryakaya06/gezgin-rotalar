/**
 * Rozetler. Kullanıcı rozeti kendisi yazar (users/{uid}/badges/{badgeId}); yanına koyduğu
 * "kanıt" listesini firestore.rules tek tek doğrular:
 *
 *  - Mekan rozetleri: kanıt mekan id'leridir; her biri için users/{uid}/visits/{id} var mı
 *    (gerçekten puanlı check-in yapılmış mı) ve mekanın kategorisi/ilçesi uyuyor mu bakılır.
 *  - Zaman rozetleri: kanıt check-in id'leridir; sahibi, günü (UTC) ve mekanın ilçesi denetlenir.
 *    Gece Kuşu'nda check-in saati (İstanbul, 22.00–04.00) denetlenir.
 *  - Etiket rozetleri (Kahve Kaşifi): kanıt mekan id'leridir; mekanın tags alanında etiket olmalı.
 *  - Sosyal rozetler: kanıt takip edilen kişiler ya da katılınan gezi planıdır.
 *
 * Her rozet kazanıldığında aynı batch'te BADGE_BONUS_POINTS puan eklenir; kurallar bunun yalnızca
 * rozet ilk kez yazılırken ve bir kez yapıldığını denetler.
 *
 * Kurallarda döngü olmadığı ve bir istekte en fazla 10 belge okunabildiği için kanıtlar kısa
 * ve sabit uzunluktadır. Bu dosyadaki kanıt bulma mantığı kurallarla birebir aynı olmalıdır.
 */

export type BadgeId =
  | 'ilk-adim'
  | 'kasif'
  | 'muze'
  | 'tarih'
  | 'doga'
  | 'manzara'
  | 'lezzet'
  | 'semt-semt'
  | 'seri'
  | 'maraton'
  | 'yuz-puan'
  | 'sosyal'
  | 'ekip'
  | 'kahve-kasifi'
  | 'gece-kusu';

/** Her rozetle kazanılan bonus puan; firestore.rules badgeBonusPoints() ile aynı olmalı. */
export const BADGE_BONUS_POINTS = 25;

export type BadgeDefinition = {
  id: BadgeId;
  title: string;
  description: string;
  /** Ionicons simge adı. */
  icon: string;
  /** Kazanmak için gereken sayı (ilerleme çubuğu için). */
  target: number;
  /** Tematik (özel) rozet; rozet rafında vurgulanır. */
  themed?: boolean;
};

export const BADGES: readonly BadgeDefinition[] = [
  { id: 'ilk-adim', title: 'İlk Adım', description: 'İlk check-in\'ini yap', icon: 'footsteps-outline', target: 1 },
  { id: 'kasif', title: 'Kaşif', description: '5 farklı mekanda check-in yap', icon: 'compass-outline', target: 5 },
  { id: 'muze', title: 'Müze Kurdu', description: '3 farklı müzeyi gez', icon: 'color-palette-outline', target: 3 },
  { id: 'tarih', title: 'Tarih Meraklısı', description: '3 farklı tarihi yeri gez', icon: 'library-outline', target: 3 },
  { id: 'doga', title: 'Doğa Dostu', description: '3 farklı parkı gez', icon: 'leaf-outline', target: 3 },
  { id: 'manzara', title: 'Manzara Avcısı', description: '3 farklı manzara noktası gez', icon: 'image-outline', target: 3 },
  { id: 'lezzet', title: 'Gurme', description: '3 farklı lezzet durağına uğra', icon: 'restaurant-outline', target: 3 },
  { id: 'semt-semt', title: 'Semt Semt', description: '3 farklı ilçede mekan gez', icon: 'map-outline', target: 3 },
  { id: 'seri', title: 'Üç Gün Üst Üste', description: '3 gün art arda check-in yap', icon: 'flame-outline', target: 3 },
  { id: 'maraton', title: 'Maraton', description: 'Aynı gün 3 farklı ilçede check-in yap', icon: 'walk-outline', target: 3 },
  { id: 'yuz-puan', title: 'Yüz Puan', description: '100 puana ulaş', icon: 'trophy-outline', target: 100 },
  { id: 'sosyal', title: 'Sosyal Gezgin', description: '5 gezgini takip et', icon: 'people-outline', target: 5 },
  { id: 'ekip', title: 'Ekip Ruhu', description: 'Bir gezi davetine katıl', icon: 'hand-left-outline', target: 1 },
  {
    id: 'kahve-kasifi',
    title: 'Kahve Kaşifi',
    description: '3 farklı kahve durağında check-in yap',
    icon: 'cafe-outline',
    target: 3,
    themed: true,
  },
  {
    id: 'gece-kusu',
    title: 'Gece Kuşu',
    description: 'Gece 22.00 ile 04.00 arasında 3 check-in yap',
    icon: 'moon-outline',
    target: 3,
    themed: true,
  },
];

/** Kategori rozetlerinin kategorisi; firestore.rules aynı eşlemeyi kullanır. */
export const CATEGORY_BADGES: Partial<Record<BadgeId, string>> = {
  muze: 'Müze',
  tarih: 'Tarihi',
  doga: 'Park',
  manzara: 'Manzara',
  lezzet: 'Lezzet',
};

export type BadgeInputs = {
  visitCount: number;
  totalPoints: number;
  /** users/{uid}/visits altındaki mekan id'leri (puan alınmış ziyaretler). */
  visitedLocationIds: string[];
  /** Kullanıcının kendi check-in'leri; time: milisaniye. */
  checkIns: { id: string; locationId: string; time: number }[];
  locations: ReadonlyMap<string, { category?: string; district?: string; tags?: readonly string[] }>;
  followingIds: string[];
  /** Kullanıcının katılımcı olduğu (sahibi olmadığı) gezi planları. */
  joinedTripIds: string[];
};

export type BadgeStatus = {
  /** Şu anki ilerleme (target'a kadar). */
  progress: number;
  target: number;
  /** Rozet hak edildiyse kurallara gönderilecek kanıt; edilmediyse null. */
  evidence: string[] | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** İstanbul saatiyle (UTC+3, yaz saati yok) 22.00–04.00 arası; kurallardaki isNight ile aynı. */
export function isNightTime(time: number) {
  const hour = Math.floor((time + 3 * HOUR_MS) / HOUR_MS) % 24;
  return hour >= 22 || hour < 4;
}
/** UTC gün numarası; kurallardaki timestamp.date() ile aynı gün sınırı. */
const utcDay = (time: number) => Math.floor(time / DAY_MS);

function status(progress: number, target: number, evidence: string[] | null): BadgeStatus {
  return { progress: Math.min(progress, target), target, evidence: progress >= target ? evidence : null };
}

/** Her biri farklı değerde (ör. ilçe) olan ilk n öğe. */
function distinctBy<T>(list: T[], key: (item: T) => string | undefined, n: number) {
  const seen = new Set<string>();
  const picked: T[] = [];
  for (const item of list) {
    const k = key(item);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    picked.push(item);
    if (picked.length === n) break;
  }
  return picked;
}

export function evaluateBadge(id: BadgeId, inputs: BadgeInputs): BadgeStatus {
  const target = BADGES.find((b) => b.id === id)!.target;
  const visited = [...new Set(inputs.visitedLocationIds)].sort();

  switch (id) {
    case 'ilk-adim':
      return status(inputs.visitCount, target, []);
    case 'yuz-puan':
      return status(inputs.totalPoints, target, []);
    case 'kasif':
      return status(visited.length, target, visited.slice(0, target));
    case 'semt-semt': {
      const picked = distinctBy(visited, (lid) => inputs.locations.get(lid)?.district, target);
      return status(picked.length, target, picked);
    }
    case 'sosyal': {
      const ids = [...new Set(inputs.followingIds)].sort();
      return status(ids.length, target, ids.slice(0, target));
    }
    case 'ekip':
      return status(inputs.joinedTripIds.length, target, inputs.joinedTripIds.slice(0, 1));
    case 'kahve-kasifi': {
      const matching = visited.filter((lid) => inputs.locations.get(lid)?.tags?.includes('kahve'));
      return status(matching.length, target, matching.slice(0, target));
    }
    case 'gece-kusu': {
      const night = [...new Set(inputs.checkIns.filter((c) => isNightTime(c.time)).map((c) => c.id))].sort();
      return status(night.length, target, night.slice(0, target));
    }
    case 'seri': {
      // En uzun ardışık gün serisi; kanıt olarak serinin son 3 gününden birer check-in.
      const byDay = new Map<number, string>();
      for (const c of [...inputs.checkIns].sort((a, b) => a.time - b.time)) {
        if (!byDay.has(utcDay(c.time))) byDay.set(utcDay(c.time), c.id);
      }
      const days = [...byDay.keys()].sort((a, b) => a - b);
      let best = days.length > 0 ? 1 : 0;
      let run = 1;
      let evidence: string[] | null = null;
      for (let i = 1; i < days.length; i++) {
        run = days[i] === days[i - 1]! + 1 ? run + 1 : 1;
        best = Math.max(best, run);
        if (run >= target && !evidence) {
          evidence = days.slice(i - target + 1, i + 1).map((d) => byDay.get(d)!);
        }
      }
      return status(best, target, evidence);
    }
    case 'maraton': {
      // Aynı UTC gününde, her biri farklı ilçede olan check-in'ler.
      const byDay = new Map<number, BadgeInputs['checkIns']>();
      for (const c of inputs.checkIns) byDay.set(utcDay(c.time), [...(byDay.get(utcDay(c.time)) ?? []), c]);
      let best = 0;
      let evidence: string[] | null = null;
      for (const list of byDay.values()) {
        const picked = distinctBy(list, (c) => inputs.locations.get(c.locationId)?.district, target);
        best = Math.max(best, picked.length);
        if (picked.length >= target && !evidence) evidence = picked.map((c) => c.id);
      }
      return status(best, target, evidence);
    }
    default: {
      const category = CATEGORY_BADGES[id]!;
      const matching = visited.filter((lid) => inputs.locations.get(lid)?.category === category);
      return status(matching.length, target, matching.slice(0, target));
    }
  }
}
