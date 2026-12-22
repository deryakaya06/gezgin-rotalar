# Manuel test planı ve hata listesi (Sprint 8)

Her sürümden önce bu liste baştan sona yürütülür. Mümkünse iki hesapla, iki cihazda (biri iOS, biri Android) test edilir; ikinci hesap "B" olarak geçer.

Otomatik testler önce çalışır:

```sh
npx turbo run check-types lint test      # tip, lint, ortak paket testleri
cd firestore-tests && npm test           # güvenlik kuralları (emülatör, 98 test)
```

## 1. Hesap

| # | Adım | Beklenen |
|---|---|---|
| 1.1 | Yeni hesapla kayıt ol (çift / arkadaş grubu) | Ana sayfa açılır, profil adı görünür |
| 1.2 | Çıkış yap, aynı hesapla tekrar gir | Puan ve geçmiş korunur |
| 1.3 | Yanlış şifreyle gir | Anlaşılır hata mesajı, uygulama çökmez |
| 1.4 | Kayıt sırasında interneti kes, sonra aç | Profil birkaç saniye içinde kendiliğinden oluşur |
| 1.5 | Ayarlar → Hesap → profil fotoğrafı ve ad değiştir | Akışta ve profilde yeni bilgiler görünür |
| 1.6 | Ayarlar → Hesap → Hesabı sil (yanlış şifre, sonra doğru şifre) | Yanlış şifrede durur; doğru şifrede adımlar gösterilir, giriş ekranına döner, aynı e-postayla tekrar kayıt olunabilir |

## 2. Keşfet ve mekanlar

| # | Adım | Beklenen |
|---|---|---|
| 2.1 | Keşfet'te kategori ve semt filtreleri | Liste anında süzülür |
| 2.2 | Uçak modunda Keşfet'i aç, sonra "Tekrar dene" | Hata kartı ve tekrar dene düğmesi; internet gelince liste yüklenir |
| 2.3 | Mekan detayı | Kapak fotoğrafı ve künyesi, harita, hava durumu kartı görünür |
| 2.4 | Hava durumu kartında yenile | Ölçüm saati güncellenir |
| 2.5 | Sponsorlu mekan | Sponsor rozeti ve kampanya metni görünür |
| 2.6 | "Buraya gidelim" ile B'yi davet et, aynı daveti tekrar gönder | İlki gönderilir, ikincisi "zaten davet edildi" der |
| 2.7 | Mekan öner, B ile oy ver | Oy sayısı iki cihazda da artar; oy geri alınabilir |

## 3. Check-in

| # | Adım | Beklenen |
|---|---|---|
| 3.1 | Fotoğraf ve notla check-in | Puan +10, akışta görünür |
| 3.2 | Aynı mekanda 24 saat içinde tekrar check-in | Check-in kaydedilir, puan verilmez |
| 3.3 | B'yi etiketle | B'ye bildirim gider |
| 3.4 | Check-in'i sil | Puan ve ziyaret sayısı geri düşer |
| 3.5 | Rotalarım'da 50'den fazla check-in | "Daha eski check-in'leri göster" ile devamı yüklenir |

## 4. Sosyal

| # | Adım | Beklenen |
|---|---|---|
| 4.1 | B'yi takip et, takibi bırak, tekrar takip et | Düğme durumu doğru, B'ye bildirim gider |
| 4.2 | B'nin check-in'ini beğen ve yorum yaz | Sayaçlar iki cihazda tutarlı |
| 4.3 | Ana sayfada kişi seçiliyken o kişiyi takipten çık | Ana sayfa "herkes" görünümüne döner |
| 4.4 | B'yi engelle | B'nin içerikleri görünmez |
| 4.5 | Bir check-in'i şikâyet et | Admin panelinde Şikâyetler'e düşer |
| 4.6 | Liderlik tablosu, uçak modunda aç | Hata kartı ve tekrar dene |
| 4.7 | Rozetler | İlk check-in sonrası "İlk Adım" rozeti açılır |

## 5. Gezi planı

| # | Adım | Beklenen |
|---|---|---|
| 5.1 | Gezi planla, durak ekle, sırayı optimize et | Toplam süre ve mesafe görünür; konumsuz durak araya girse de bacaklar doğru |
| 5.2 | Takvimden bugünü seç | Hava kartında "Canlı" rozeti, İstanbul geneli ve durakların semtleri |
| 5.3 | 3 gün sonrasını seç | O günün tahmini; 5 günden sonrası için "tahmin yok" |
| 5.4 | "O gün İstanbul'da" kartında bir oyunu nota ekle | Not satırı bir kez eklenir |
| 5.5 | B'yi plana davet et, B kabul etsin | B planı görür, sohbete yazabilir |
| 5.6 | Plan sohbetinde anket aç, iki hesapla oy ver, oyu değiştir | Sayılar doğru; bağlantı koparsa eski oy geri gelir |
| 5.7 | Tiyatro ve Sergiler ekranı | Gün ve tür süzgeçleri, "Bilet var", aşağı çekip yenileme |

## 6. Admin paneli (web)

| # | Adım | Beklenen |
|---|---|---|
| 6.1 | `/admin` adresine admin olmayan hesapla gir | Giriş reddedilir |
| 6.2 | Mekan ekle, düzenle, kapak fotoğrafı yükle | Mobilde 5 dakika içinde görünür (önbellek) |
| 6.3 | Öneriyi onayla / reddet | Öneren kişiye bildirim gider |
| 6.4 | Eski adresler (`/locations` gibi) | `/admin/...` adresine yönlenir |
| 6.5 | Tanıtım sitesi, `/gizlilik`, `/kosullar` | Sayfalar açılır, mobil genişlikte düzgün |

## 7. Sponsorluk akışı (uçtan uca)

Otomatik karşılığı: `firestore-tests/rules.test.mjs` → "sponsorluk akışı (uçtan uca)".

| # | Adım | Beklenen |
|---|---|---|
| 7.1 | Admin: mekanı "sponsorlu" işaretle, sponsor adı ve kampanya yaz | Mobil mekan detayında sponsor kartı |
| 7.2 | Admin: Duyurular → bu mekan için duyuru yayınla | Mobilde bildirimlerde okunmamış duyuru |
| 7.3 | Mobil: bildirimleri aç | Okunmamış sayısı sıfırlanır |
| 7.4 | Mobil: duyurudan mekana git, check-in yap | Puan verilir |
| 7.5 | Admin: Sponsorlar sayfası | Check-in, ziyaretçi, beğeni ve son check-in sayıları güncel |
| 7.6 | Admin: sponsorluğu kaldır, duyuruyu sil | Mobilde rozet ve duyuru kalkar; bu mekana yeni duyuru yazılamaz |

## Hata listesi

Sprint 8 denetiminde bulunan hatalar ve durumları.

| # | Hata | Yer | Durum |
|---|---|---|---|
| 1 | Kayıt sırasında profil yazılamazsa kullanıcı profilsiz kalıyordu | `context/auth.tsx`, `login.tsx` | Düzeltildi: tekrar deneme ve 5 sn sonra kendiliğinden kurtarma |
| 2 | Eski profil taşınırken takipçi aynası üzerine yazılıyordu | `services/users.ts` | Düzeltildi |
| 3 | Öneri modeli, silinmiş mekanlara ait etkileşimlerde çöküyordu | `packages/shared/src/recommend.ts` | Düzeltildi, test eklendi |
| 4 | Ana sayfada hızlı geçişte eski yükleme yenisinin üzerine yazıyordu | `(tabs)/index.tsx` | Düzeltildi |
| 5 | Takipten çıkılan kişi ana sayfada seçili kalıyordu | `(tabs)/index.tsx` | Düzeltildi |
| 6 | Beğeni sayısı yenilemeden sonra eski değerde kalıyordu | `like-button.tsx` | Düzeltildi |
| 7 | Keşfet, liderlik ve rotalar yükleme hatasında boş ekran gösteriyordu | `load-error.tsx` | Düzeltildi: hata kartı ve tekrar dene |
| 8 | Takip düğmesi durum yüklenmeden basılabiliyordu; hata sessizdi | `use-follow.ts` | Düzeltildi |
| 9 | Puan kuralı reddedince check-in tamamen kayboluyordu | `services/checkins.ts` | Düzeltildi: puansız tekrar denenir |
| 10 | Anket oyu değiştirilirken hata olursa oy kayboluyordu | `services/polls.ts` | Düzeltildi: eski oy geri yazılır |
| 11 | Anket oyları yüklenmeden düğmeler basılabiliyordu | `poll-card.tsx` | Düzeltildi |
| 12 | Mekan davetinde "zaten davetli" ile "gönderilemedi" ayrılmıyordu | `services/invites.ts`, `location/[id].tsx` | Düzeltildi |
| 13 | Rota tahmini konumsuz duraktan sonraki bacağı atlıyordu | `route-optimizer.ts` | Düzeltildi, test eklendi |
| 14 | Profiller tek tek çekiliyordu (akışta onlarca istek) | `services/users.ts`, `feed.ts` | Performans: toplu ve önbellekli |
| 15 | Mekan listesi her ekranda yeniden çekiliyordu | `services/locations.ts` | Performans: 5 dk önbellek |
| 16 | Öneri ağırlıkları her açılışta yeniden hesaplanıyordu; rozet girdileri her ekranda çekiliyordu | `use-recommender.ts`, `badges.ts` | Performans: cihazda saklanır, boşta hesaplanır |
| 17 | Bekleyen öneriler sınırsız dinleniyordu | `services/suggestions.ts` | Performans: en fazla 100 |

Açık kalanlar: öneri listesinde her satır kendi oyunu ayrı okur (100 satırla sınırlı olduğu için kabul edildi).
