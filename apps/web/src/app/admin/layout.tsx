import type { Metadata } from 'next';

import { AdminAuthProvider } from '@/lib/admin-auth';

export const metadata: Metadata = {
  title: { default: 'Yönetim', template: '%s · Gezgin Rotalar Yönetim' },
  description: 'Mekanları ve sponsorlu içerikleri yönetme paneli',
  robots: { index: false, follow: false },
};

/** /admin altındaki her sayfa: oturum ve admin yetkisi bu sağlayıcıdan okunur. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminAuthProvider>{children}</AdminAuthProvider>;
}
