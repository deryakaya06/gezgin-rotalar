# Gezgin Rotalar

Çiftlerin ve arkadaş gruplarının gezdikleri yerlerde check-in yapıp puan topladığı, birbirlerinin rotalarını takip ettiği mobil uygulama.

## Yapı

| Klasör | İçerik |
|---|---|
| `apps/mobile` | Expo / React Native uygulaması (Expo Router) |
| `apps/web` | Next.js: tanıtım sitesi (`/`, `/gizlilik`, `/kosullar`) ve admin paneli (`/admin`) |
| `packages/shared` | Ortak Firestore tipleri ve sabitler (`@repo/shared`) |
| `packages/ui`, `packages/eslint-config`, `packages/typescript-config` | Turborepo paketleri |
| `firestore.rules`, `firestore.indexes.json` | Firestore güvenlik kuralları ve indexler |
| `firestore-tests` | Kuralların emülatör testleri |
| `scripts` | Başlangıç mekan verisi (`locations.json`), yükleme betikleri, simge üretici |
| `docs` | [Test planı ve hata listesi](docs/test-plani.md), [mağaza metinleri](docs/magaza-metinleri.md), [yayın rehberi](docs/yayin-rehberi.md) |

## Başlangıç

Gereksinimler: Node.js 24+, npm 11. Kural testleri için Java.

```sh
npm install
cd apps/mobile && npx expo start
```

## Firebase

Proje ücretsiz **Spark** planında; Cloud Functions kullanılmıyor. Puan ve sayaç güncellemelerini istemci tek bir batch ile yazar, `firestore.rules` bu yazımların tutarlı olduğunu doğrular.

```sh
# Kural testleri (emülatörde)
cd firestore-tests && npm install && npm test

# Kuralları ve indexleri yayınlama
npx firebase-tools deploy --only firestore
```

## Web: tanıtım sitesi ve admin paneli

```sh
npm run admin   # tanıtım: http://localhost:3001, admin: http://localhost:3001/admin
```

Yalnızca `role: "admin"` olan hesaplar girebilir. Mekan ekleme, düzenleme, silme, sponsorlu işaretleme, kapak fotoğrafı yükleme ve OpenStreetMap'ten konum bulma buradan yapılır.

## Mekanlar

`locations` koleksiyonuna yalnızca admin yazabilir. Bir hesabı admin yapmak için Firebase Console'da o hesabın `users/{uid}` dokümanına `role` = `admin` (string) alanı ekle. Kullanıcılar bu alanı kendileri ekleyemez.

```sh
# scripts/locations.json içindeki mekanları yükler/günceller (tekrar çalıştırmak güvenli)
npm run seed:locations

# Eksik alanlı / kopya mekanları listeler; --delete ile listelenenlerden verilenleri siler
npm run locations:audit
npm run locations:audit -- --delete <id> <id>
```

Betikler admin e-postasını ve şifreyi çalıştırıldıklarında sorar; şifre ekranda görünmez ve terminal geçmişine kaydedilmez.

Kapak fotoğrafları Wikipedia/Wikimedia Commons'taki serbest lisanslı görsellerden alınır ve Cloudinary'ye yüklenir. Lisanslar fotoğrafçının adını istediği için künye (`coverPhotoCredit`) mekan detayında gösterilir.

```sh
npm run covers:fetch -- --dry-run   # ne bulunacağını gösterir
npm run covers:fetch                # fotoğrafı olmayanları çeker, locations.json'a yazar
```

## Tema

Renkler yalnızca `apps/mobile/src/constants/theme.ts` içinde tanımlanır (açık/koyu). Bileşenler renkleri `useTheme()` ile okur; ortak arayüz parçaları `apps/mobile/src/components/ui/` altındadır.

## Yayın

Web Vercel'de (`apps/web` kök dizin), mobil EAS Build ile derlenir. Adımlar: [docs/yayin-rehberi.md](docs/yayin-rehberi.md).

```sh
cd apps/mobile
eas build --profile preview --platform android     # iç test (.apk)
eas build --profile production --platform all      # mağaza derlemesi
eas submit --profile production --platform ios     # / android
```
