// Uygulama simgelerini tek bir SVG tasarımından üretir (Pastel palet).
// Çalıştırma: node scripts/generate-icons.mjs
// Çıktılar: apps/mobile/assets/images/{icon, android-icon-*, splash-icon, favicon}.png
//           apps/web/src/app/icon.png (sitenin sekme simgesi)
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mobile = join(root, 'apps/mobile/assets/images');

const CREAM = '#FBF6F1';
const SAGE = '#5F7D69';
const PINK = '#E8A3A1';

/**
 * Simge: alttan başlayan kıvrımlı, kesik çizgili bir rota ve sonunda pembe bir konum iğnesi.
 * 1024'lük tuvalde çizilir; scale ve offset ile Android'in güvenli alanına sığdırılır.
 */
function glyph({ route = SAGE, pin = PINK, hole = CREAM, scale = 1 } = {}) {
  const t = (1 - scale) * 512;
  return `
  <g transform="translate(${t} ${t}) scale(${scale}) translate(10 -30)">
    <path d="M250 800 C 330 800, 330 690, 420 690 S 560 760, 628 772"
          fill="none" stroke="${route}" stroke-width="52" stroke-linecap="round" stroke-dasharray="2 92"/>
    <circle cx="250" cy="800" r="50" fill="${route}"/>
    <path d="M640 790 C 640 790, 450 570, 450 410 A 190 190 0 1 1 830 410 C 830 570, 640 790, 640 790 Z" fill="${pin}"/>
    <circle cx="640" cy="410" r="78" fill="${hole}"/>
  </g>`;
}

const svg = (content, background) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  ${background ? `<rect width="1024" height="1024" fill="${background}"/>` : ''}${content}</svg>`);

async function write(name, input, size = 1024, dir = mobile) {
  mkdirSync(dir, { recursive: true });
  await sharp(input).resize(size, size).png().toFile(join(dir, name));
  console.log('✓', join(dir, name).replace(root + '/', ''));
}

// iOS ve genel simge: saydamlık olmadan, tam kare.
await write('icon.png', svg(glyph(), CREAM));
// Android uyarlanabilir simge: ön plan saydam ve ortadaki güvenli alanda (%66), arka plan düz krem.
await write('android-icon-foreground.png', svg(glyph({ scale: 0.68 })));
await write('android-icon-background.png', svg('', CREAM));
// Android 13 temalı simge: tek renk, sistem yeniden boyar.
await write('android-icon-monochrome.png', svg(glyph({ route: '#000', pin: '#000', hole: 'transparent', scale: 0.68 })));
// Açılış ekranı: saydam zemin üstünde simge (zemin rengi app.json'da).
await write('splash-icon.png', svg(glyph()));
await write('favicon.png', svg(glyph(), CREAM), 48);
await write('icon.png', svg(glyph(), CREAM), 512, join(root, 'apps/web/src/app'));
