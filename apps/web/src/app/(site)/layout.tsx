import Link from 'next/link';

import { SITE } from '@/lib/site';

import styles from './site.module.css';

/** Tanıtım sitesi ve yasal sayfalar: üstte marka ve bağlantılar, altta yasal bağlantılar. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.site}>
      <header className={styles.header}>
        <div className={`${styles.wrap} ${styles.headerInner}`}>
          <Link href="/" className={styles.brand}>
            {SITE.name}
          </Link>
          <nav className={styles.nav} aria-label="Site">
            <Link href="/#ozellikler">Özellikler</Link>
            <Link href="/#sponsorluk">Sponsorluk</Link>
            <Link href="/gizlilik">Gizlilik</Link>
          </nav>
        </div>
      </header>
      {children}
      <footer className={styles.footer}>
        <div className={`${styles.wrap} ${styles.footerInner}`}>
          <span>© 2026 {SITE.name} · İstanbul</span>
          <span>
            <Link href="/gizlilik">Gizlilik Politikası</Link> · <Link href="/kosullar">Kullanım Koşulları</Link> ·{' '}
            <a href={`mailto:${SITE.contactEmail}`}>İletişim</a>
          </span>
        </div>
      </footer>
    </div>
  );
}
