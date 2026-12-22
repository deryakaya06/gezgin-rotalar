import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // packages/shared TypeScript kaynağı olarak yayınlanır; Next onu derlemeli.
  transpilePackages: ['@repo/shared'],
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'res.cloudinary.com' }],
  },
  // Yönetim paneli /admin altına taşındı; eski yer imleri yeni adrese gider.
  redirects() {
    return ['login', 'locations', 'reports', 'suggestions', 'sponsors', 'announcements'].flatMap((section) => [
      { source: `/${section}`, destination: `/admin/${section}`, permanent: true },
      { source: `/${section}/:path*`, destination: `/admin/${section}/:path*`, permanent: true },
    ]);
  },
};

export default nextConfig;
