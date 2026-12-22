import type { Metadata } from 'next';

import styles from './site.module.css';

export const metadata: Metadata = {
  title: { absolute: 'Gezgin Rotalar · İstanbul’u birlikte keşfet' },
  description:
    'Gezgin Rotalar ile İstanbul’un tarihi yerlerini, müzelerini ve manzaralarını keşfet; check-in yap, puan ve rozet topla, gezini arkadaşlarınla planla.',
};

const FEATURES = [
  { icon: '🧭', title: 'Keşfet', text: 'İstanbul’un tarihi yerleri, müzeleri, parkları ve manzara noktaları; harita ve ilçe filtreleriyle.' },
  { icon: '📍', title: 'Check-in ve puan', text: 'Gittiğin yerde fotoğraflı check-in yap, puan kazan, lider tablosunda yüksel.' },
  { icon: '🏅', title: 'Rozetler', text: 'Müze Kurdu’ndan Maraton’a; gezdikçe yeni rozetler aç.' },
  { icon: '🗓️', title: 'Gezi planla', text: 'Durakları seç, en kısa rota otomatik dizilsin; tahmini süreyi ve haritayı gör.' },
  { icon: '⛅', title: 'Hava ve etkinlikler', text: 'Planın gününün hava durumu meteorolojiden, o gün sahnedeki oyunlar ve açık sergiler İBB’den.' },
  { icon: '💌', title: 'Birlikte gez', text: 'Arkadaşlarını gezine davet et, plan içinde sohbet et, oylamayla karar verin.' },
  { icon: '✨', title: 'Sana özel öneriler', text: 'Cihazında çalışan öneri modeli zevkine uyan mekanları ve sana benzeyen gezginleri bulur.' },
  { icon: '🔒', title: 'Gizlilik senin elinde', text: 'Engelleme, şikâyet ve hesap ayarlarıyla kimin neyi gördüğünü sen belirlersin.' },
];

export default function Home() {
  return (
    <main>
      <section className={`${styles.wrap} ${styles.hero}`}>
        <h1>İstanbul’u birlikte keşfet.</h1>
        <p className={styles.lead}>
          Gezgin Rotalar; çiftler ve arkadaş grupları için bir şehir keşif uygulaması. Mekanlarda check-in yap,
          anılarını paylaş, puan ve rozet topla, bir sonraki gezini birlikte planla.
        </p>
        <div className={styles.badges}>
          <span className={styles.storeBadge}>
            App Store <span>yakında</span>
          </span>
          <span className={styles.storeBadge}>
            Google Play <span>yakında</span>
          </span>
        </div>
      </section>

      <section id="ozellikler" className={styles.section}>
        <div className={styles.wrap}>
          <h2>Neler yapabilirsin?</h2>
          <p className={styles.sectionLead}>Keşfetmekten planlamaya, gezinin her adımı tek uygulamada.</p>
          <div className={styles.grid}>
            {FEATURES.map((f) => (
              <article key={f.title} className={styles.card}>
                <div className={styles.icon} aria-hidden>
                  {f.icon}
                </div>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="sponsorluk" className={styles.section}>
        <div className={styles.wrap}>
          <div className={styles.sponsor}>
            <h2>Mekanınızı gezginlerle buluşturun</h2>
            <p className={styles.sectionLead}>
              Kafe, müze ya da etkinlik alanı işletiyorsanız Gezgin Rotalar’da sponsorlu mekan olabilirsiniz.
            </p>
            <ul>
              <li>Keşfet listesinde ve haritada öne çıkan “Sponsorlu” rozeti</li>
              <li>Check-in yapanlara özel kampanya ve indirim metni</li>
              <li>Takipçilere duyuru gönderme</li>
              <li>Check-in, ziyaretçi ve fotoğraf istatistikleri</li>
            </ul>
            <p>
              Başvuru için <a href="/kosullar#iletisim">iletişim bilgilerimizden</a> bize yazın.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
