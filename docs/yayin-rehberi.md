# Yayın rehberi

Sürüm çıkarmadan önce [test planı](test-plani.md) yürütülür. Bu adımlar hesap sahibi tarafından çalıştırılır; hiçbir adımda şifre bir dosyaya ya da sohbete yazılmaz.

## 0. Hazırlık (bir kez)

- [ ] `apps/web/src/lib/site.ts` → `contactEmail` gerçek destek adresiyle değiştirilir.
- [ ] `/gizlilik` ve `/kosullar` metinleri gözden geçirilir (taslaktır; gerekirse bir hukukçuya okutulur).
- [ ] Uygulama simgesi son haline getirilir (`node scripts/generate-icons.mjs` ile yeniden üretilebilir).
- [ ] Apple Developer hesabı (yıllık 99 $) ve Google Play Console hesabı (bir kez 25 $) açılır.

## 1. Firestore kuralları ve indexler

Hesap silme ve sponsorluk kuralları ile `comments.userId` indexi yeni. Ana depodan (okul deposundan değil):

```sh
cd firestore-tests && npm test        # önce emülatörde 98 test geçmeli
cd .. && npx firebase-tools deploy --only firestore
```

## 2. Web (tanıtım sitesi + admin paneli) — Vercel

1. vercel.com → **Add New → Project** → GitHub deposunu seç.
2. **Root Directory:** `apps/web`. Framework Next.js olarak algılanır (`apps/web/vercel.json`). Ortam değişkeni gerekmez (Firebase istemci ayarları `packages/shared` içinde, gizli değildir).
3. **Deploy.** Çıkan adres: `https://<proje>.vercel.app`
4. Firebase Console → Authentication → Settings → **Authorized domains** → bu adresi ekle (yoksa admin girişi çalışmaz).
5. Kontrol: `/` tanıtım, `/gizlilik`, `/kosullar`, `/admin` giriş ekranı açılmalı; eski `/locations` adresi `/admin/locations`'a yönlenmeli.

Sonraki her `main` push'u otomatik yayınlanır; diğer dallar önizleme adresi alır.

## 3. Mobil — EAS Build

```sh
npm install -g eas-cli
cd apps/mobile
eas login
eas init                                  # projeyi EAS'e bağlar, app.json'a projectId yazar
```

Önce iç test:

```sh
eas build --profile preview --platform android   # .apk, telefona doğrudan kurulur
```

Mağaza derlemesi (sürüm numarası EAS'te tutulur ve her derlemede artar):

```sh
eas build --profile production --platform all
```

İlk iOS derlemesinde EAS, Apple hesabıyla giriş ister ve sertifikaları kendisi oluşturur.

## 4. Mağazalara gönderme — EAS Submit

Önce mağazada uygulama kaydı açılır ve [mağaza metinleri](magaza-metinleri.md) girilir:

- **App Store Connect:** My Apps → + → Bundle ID `com.gezginrotalar.app`.
- **Google Play Console:** Create app → paket adı ilk yüklemede `com.gezginrotalar.app` olarak sabitlenir. İlk `.aab` dosyası elle yüklenir (Play bunu ister), sonrakiler `eas submit` ile gider.

```sh
eas submit --profile production --platform ios
eas submit --profile production --platform android
```

- iOS: derleme TestFlight'a düşer → kendin dene → App Review'a gönder. Test için inceleme ekibine bir deneme hesabı verilir (App Review Information → Sign-in required).
- Android: önce **Internal testing** kanalı; sorun yoksa **Production**. Yeni kişisel hesaplarda Google, üretime çıkmadan önce 12 test kullanıcısıyla 14 günlük kapalı test isteyebilir.

## 5. Sürüm sonrası

- [ ] Sponsorluk akışı canlıda bir kez denenir ([test planı §7](test-plani.md#7-sponsorluk-akışı-uçtan-uca)).
- [ ] `app.json` → `expo.version` bir sonraki sürüm için artırılır (ör. 1.0.1).
