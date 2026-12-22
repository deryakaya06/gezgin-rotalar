import type { Metadata } from 'next';
import { IBM_Plex_Mono, IBM_Plex_Sans, Lora, Nunito } from 'next/font/google';

import './globals.css';

// Yönetim paneli IBM Plex; tanıtım sitesi uygulamayla aynı Lora + Nunito.
const sans = IBM_Plex_Sans({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600'], variable: '--font-sans' });
const mono = IBM_Plex_Mono({ subsets: ['latin', 'latin-ext'], weight: ['400', '500'], variable: '--font-mono' });
const display = Lora({ subsets: ['latin', 'latin-ext'], weight: ['500', '600'], variable: '--font-display' });
const body = Nunito({ subsets: ['latin', 'latin-ext'], weight: ['400', '600', '700'], variable: '--font-body' });

export const metadata: Metadata = {
  title: { default: 'Gezgin Rotalar', template: '%s · Gezgin Rotalar' },
  description: 'İstanbul’u birlikte keşfet: mekanlarda check-in yap, puan topla, gezini planla.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className={`${sans.variable} ${mono.variable} ${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
