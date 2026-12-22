import type { Metadata } from 'next';
import Link from 'next/link';

import { SITE } from '@/lib/site';

import styles from '../site.module.css';

export const metadata: Metadata = {
  title: 'Kullanım Koşulları',
  description: 'Gezgin Rotalar uygulamasını kullanma koşulları.',
};

export default function TermsPage() {
  return (
    <main className={`${styles.wrap} ${styles.legal}`}>
      <h1>Kullanım Koşulları</h1>
      <p className={styles.updated}>Son güncelleme: {SITE.legalUpdatedAt}</p>

      <p>
        {SITE.name}’ı kullanarak bu koşulları ve <Link href="/gizlilik">Gizlilik Politikası</Link>’nı kabul etmiş
        olursun.
      </p>

      <h2>Hesabın</h2>
      <ul>
        <li>Hesap açmak için en az 13 yaşında olmalısın.</li>
        <li>Hesabının güvenliğinden ve hesabınla yapılan paylaşımlardan sen sorumlusun.</li>
        <li>Hesabını dilediğin zaman uygulamadaki ayarlardan silebilirsin.</li>
      </ul>

      <h2>Paylaştığın içerik</h2>
      <p>
        Check-in, fotoğraf, yorum ve mesajlarının sahibi sensin. Bunları uygulamada göstermemiz için bize gerekli,
        münhasır olmayan kullanım iznini verirsin; içeriği sildiğinde bu izin de sona erer.
      </p>
      <p>Şunları paylaşmamalısın:</p>
      <ul>
        <li>Başkalarının kişisel bilgileri ya da izinsiz çekilmiş fotoğrafları,</li>
        <li>Hakaret, taciz, nefret söylemi, şiddet ya da müstehcen içerik,</li>
        <li>Başkasına ait telif hakkı korumalı içerik,</li>
        <li>Spam, yanıltıcı içerik ya da puan sistemini kötüye kullanma girişimleri.</li>
      </ul>

      <h2>Moderasyon</h2>
      <p>
        Uygunsuz içerikleri uygulama içinden şikâyet edebilir, kişileri engelleyebilirsin. Şikâyetleri inceler,
        koşullara aykırı içerikleri kaldırır, tekrarlayan ihlallerde hesabı kapatabiliriz.
      </p>

      <h2>Sponsorlu içerik</h2>
      <p>
        “Sponsorlu” olarak işaretlenen mekanlar ve kampanyalar iş ortaklarımıza aittir. Kampanya koşullarından ilgili
        işletme sorumludur.
      </p>

      <h2>Üçüncü taraf bilgileri</h2>
      <p>
        Hava durumu Meteoroloji Genel Müdürlüğü’nden, tiyatro ve sergi programı İBB Şehir Tiyatroları ve İBB Kültür
        AŞ’den alınır ve bilgilendirme amaçlıdır. Bilet ve kesin program için ilgili kurumun sayfası esas alınmalıdır.
      </p>

      <h2>Sorumluluk</h2>
      <p>
        Uygulama “olduğu gibi” sunulur. Mekan bilgileri, rota ve süre tahminleri yol gösterici niteliktedir;
        gezilerinde kendi güvenliğine dikkat etmelisin.
      </p>

      <h2 id="iletisim">İletişim</h2>
      <p>
        Sorular, sponsorluk başvuruları ve talepler için: <a href={`mailto:${SITE.contactEmail}`}>{SITE.contactEmail}</a>
      </p>
    </main>
  );
}
