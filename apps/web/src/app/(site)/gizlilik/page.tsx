import type { Metadata } from 'next';

import { SITE } from '@/lib/site';

import styles from '../site.module.css';

export const metadata: Metadata = {
  title: 'Gizlilik Politikası',
  description: 'Gezgin Rotalar’ın hangi verileri neden işlediği, kimlerle paylaştığı ve haklarınız.',
};

/**
 * Uygulamanın gerçekte yaptıklarına göre yazıldı (Firebase Auth + Firestore, fotoğraflar
 * Cloudinary'de, cihaz konumu alınmaz, analitik/reklam yok). Özellik eklendikçe güncellenmeli.
 */
export default function PrivacyPage() {
  return (
    <main className={`${styles.wrap} ${styles.legal}`}>
      <h1>Gizlilik Politikası</h1>
      <p className={styles.updated}>Son güncelleme: {SITE.legalUpdatedAt}</p>

      <p>
        Bu politika, {SITE.name} mobil uygulamasını ve bu web sitesini kullanırken kişisel verilerinin nasıl
        işlendiğini anlatır. 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında aydınlatma metni
        yerine de geçer.
      </p>

      <h2>Topladığımız veriler</h2>
      <table>
        <thead>
          <tr>
            <th>Veri</th>
            <th>Neden</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>E-posta adresi ve şifre</td>
            <td>Hesap oluşturma ve giriş. Şifre bizde değil, Firebase Authentication’da şifrelenmiş olarak tutulur.</td>
          </tr>
          <tr>
            <td>Görünen ad, hesap türü (çift/arkadaş), profil fotoğrafı</td>
            <td>Profilinin diğer kullanıcılara gösterilmesi.</td>
          </tr>
          <tr>
            <td>Check-in’ler: mekan, not, fotoğraf, etiketlediğin kişiler, tarih</td>
            <td>Akışta paylaşım, puan ve rozet hesaplama, istatistikler.</td>
          </tr>
          <tr>
            <td>Takip, beğeni, yorum, gezi planları, plan sohbetleri ve oylamalar</td>
            <td>Sosyal özelliklerin çalışması.</td>
          </tr>
          <tr>
            <td>Şikâyet, engelleme ve mekan önerileri</td>
            <td>Topluluk güvenliği ve moderasyon.</td>
          </tr>
          <tr>
            <td>Bildirimler</td>
            <td>Takip, davet ve yorum gibi olayları sana haber vermek.</td>
          </tr>
        </tbody>
      </table>

      <h2>Toplamadığımız veriler</h2>
      <ul>
        <li>Cihazının konumunu almayız. Hava durumu, seçtiğin mekanın kayıtlı adresine göre sorgulanır.</li>
        <li>Reklam, reklam kimliği ya da analitik/izleme aracı kullanmayız.</li>
        <li>Rehberine, mikrofonuna ya da kameranın sürekli erişimine ihtiyaç duymayız; fotoğraf yalnızca sen seçtiğinde yüklenir.</li>
      </ul>

      <h2>Cihazında kalan veriler</h2>
      <p>
        Akış tercihlerin ve gizlediğin öneriler yalnızca cihazında saklanır. Sana özel öneriler, cihazında çalışan
        bir model tarafından hesaplanır; bu hesaplama için verilerin başka bir sunucuya gönderilmez.
      </p>

      <h2>Kimler görebilir?</h2>
      <p>
        Profilin, check-in’lerin, yorumların ve beğenilerin uygulamadaki diğer kullanıcılar tarafından görülebilir.
        Engellediğin kişiler seni akışında görmez. Gezi planları ve plan sohbetleri yalnızca plana katılanlara
        açıktır. Bildirimlerini yalnızca sen görürsün.
      </p>

      <h2>Hizmet sağlayıcılar</h2>
      <ul>
        <li>
          <strong>Google Firebase</strong> (kimlik doğrulama ve veritabanı). Veriler Google’ın sunucularında, yurt
          dışında saklanabilir; hesap oluştururken bu aktarıma onay vermiş olursun.
        </li>
        <li>
          <strong>Cloudinary</strong> (yüklediğin fotoğrafların saklanması ve gösterilmesi).
        </li>
        <li>
          <strong>Meteoroloji Genel Müdürlüğü</strong> ve <strong>İBB</strong> (hava durumu ile tiyatro ve sergi
          programı). Bu kaynaklara yalnızca mekan koordinatı ve tarih gider, kişisel verin gitmez.
        </li>
      </ul>
      <p>Verilerini satmayız ve reklam amacıyla kimseyle paylaşmayız.</p>

      <h2>Saklama ve silme</h2>
      <p>
        Verilerin hesabın açık olduğu sürece saklanır. Uygulamada <em>Ayarlar → Hesap → Hesabı Sil</em> ile hesabını
        ve sana ait içerikleri (profil, check-in’ler, yorumlar, takip ilişkileri, bildirimler) kalıcı olarak
        silebilirsin. Silme talebini <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a> adresine
        yazarak da iletebilirsin; en geç 30 gün içinde yerine getiririz.
      </p>

      <h2>Haklarınız</h2>
      <p>
        KVKK’nın 11. maddesi uyarınca verilerinin işlenip işlenmediğini öğrenme, düzeltilmesini ya da silinmesini
        isteme ve işlemeye itiraz etme haklarına sahipsin. Taleplerin için{' '}
        <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a> adresine yazabilirsin.
      </p>

      <h2>Çocuklar</h2>
      <p>Uygulama 13 yaşından küçükler için tasarlanmamıştır ve bilerek onlardan veri toplamayız.</p>

      <h2>Değişiklikler</h2>
      <p>
        Bu politikayı güncellediğimizde tarihini değiştirir, önemli değişiklikleri uygulama içinde duyururuz.
      </p>
    </main>
  );
}
