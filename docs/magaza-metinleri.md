# Mağaza metinleri ve görseller

App Store Connect ve Google Play Console'a girilecek metinler. Karakter sınırları parantez içinde.

## Ortak

- **Uygulama adı** (30): Gezgin Rotalar
- **Kategori:** Seyahat (ikincil: Sosyal Ağ)
- **Yaş sınırı:** 12+ (kullanıcı içeriği: yorum ve fotoğraf; şikâyet ve engelleme var)
- **Destek adresi:** `apps/web/src/lib/site.ts` içindeki `contactEmail` (gerçek adresle değiştirilmeli)
- **Gizlilik politikası:** `https://<vercel-alan-adı>/gizlilik`
- **Kullanım koşulları:** `https://<vercel-alan-adı>/kosullar`
- **Paket kimliği:** `com.gezginrotalar.app` (iOS ve Android)

## App Store

**Alt başlık** (30): İstanbul'u birlikte keşfedin

**Tanıtım metni** (170):
Sevgilinle ya da arkadaşlarınla gezdiğin yerlerde check-in yap, puan topla, rozet kazan. Hava durumu ve o günün tiyatro ve sergileriyle geziyi birlikte planla.

**Anahtar kelimeler** (100):
gezi,rota,istanbul,check-in,mekan,çift,arkadaş,keşfet,plan,rozet,tiyatro,sergi,hava durumu

**Açıklama** (4000):

Gezgin Rotalar, İstanbul'u birlikte gezenler için: çiftler ve arkadaş grupları gittikleri yerleri kaydeder, birbirlerinin rotalarını takip eder ve yeni yerler keşfeder.

CHECK-IN YAP, PUAN TOPLA
Gittiğin mekanda fotoğraf ve notla check-in yap. Her yeni ziyaret puan kazandırır, puanlar liderlik tablosunda yarışır. İlk Adım'dan Semt Semt'e, Müze Kurdu'ndan Gurme'ye rozetler açılır.

GEZİYİ BİRLİKTE PLANLA
Durakları seç, uygulama en kısa sırayı ve yürüme süresini hesaplasın. Planladığın günün hava durumunu Meteoroloji'nin güncel verileriyle, durakların bulunduğu semtlere göre gör. O gün sahnede olan oyunları ve açık sergileri plana ekle. Arkadaşlarını plana davet et, plan sohbetinde anket açıp karar verin.

SANA GÖRE ÖNERİLER
Uygulama, gittiğin yerlerden ve beğendiklerinden öğrenir; öneriler cihazında hesaplanır.

ARKADAŞLARINLA
Arkadaşlarını takip et, check-in'lerini beğen ve yorum yap, "buraya gidelim" diye mekan daveti gönder. Eksik bir mekan mı var? Öner, topluluk oylasın.

GÜVENLİ
İstemediğin kişiyi engelleyebilir, uygunsuz içeriği şikâyet edebilirsin. Hesabını ve tüm verilerini ayarlardan istediğin an silebilirsin.

**Bu sürümde yenilikler:** İlk sürüm.

## Google Play

**Kısa açıklama** (80): Gezdiğin yerlerde check-in yap, puan topla, geziyi arkadaşlarınla planla.

**Tam açıklama** (4000): App Store açıklamasının aynısı.

### Veri güvenliği formu

| Veri | Toplanıyor | Amaç | Paylaşılıyor |
|---|---|---|---|
| E-posta adresi | Evet | Hesap | Hayır |
| Ad (görünen ad) | Evet | Uygulama işlevi | Hayır |
| Fotoğraflar | Evet (kullanıcı eklerse) | Uygulama işlevi | Hayır (Cloudinary'de barındırılır) |
| Kullanıcı içeriği (not, yorum) | Evet | Uygulama işlevi | Hayır |
| Konum | Hayır (cihaz konumu okunmaz) | — | — |

- Veriler aktarım sırasında şifrelenir (HTTPS): Evet
- Kullanıcı veri silme isteyebilir: Evet (uygulama içinde: Ayarlar → Hesap → Hesabı sil)

### App Store gizlilik etiketleri

"Kullanıcıya bağlı veriler": İletişim bilgisi (e-posta), Kullanıcı içeriği (fotoğraf, diğer içerik), Tanımlayıcılar (kullanıcı kimliği). İzleme (tracking): Yok.

## Görseller

| Görsel | Boyut | Kaynak |
|---|---|---|
| Uygulama simgesi | 1024×1024 | `apps/mobile/assets/images/icon.png` (`node scripts/generate-icons.mjs` ile üretilir) |
| Play öne çıkan görsel | 1024×500 | Krem zemin, simge ve alt başlık |
| iPhone ekran görüntüleri | 1320×2868 (6.9") | En az 3, en çok 10 |
| Android ekran görüntüleri | 1080×1920 veya üstü | En az 2 |

Önerilen ekran görüntüsü sırası ve üst yazıları:

1. Keşfet — "İstanbul'un en güzel yerleri tek listede"
2. Mekan detayı (hava durumu kartıyla) — "Gitmeden önce havaya bak"
3. Gezi Planla — "Rotanı birlikte planla"
4. Tiyatro ve Sergiler — "O gün şehirde ne var?"
5. Ana sayfa akışı — "Arkadaşların nerede?"
6. Rozetler ve liderlik — "Puan topla, rozet kazan"

Ekran görüntüleri gerçek cihazdan ya da simülatörden alınır, açık temada, örnek hesapla (gerçek kişilerin adı ve fotoğrafı olmadan).
