// Gizlilik modundan (Sprint 9) önceki check-in'lere visibility: 'public' ekler. Sorgular yalnızca
// bu alanı olan paylaşımları döndürdüğü için eski check-in'ler ancak böyle akışta görünür.
// Uygulama her kullanıcının kendi eski kayıtlarını ilk girişte de taşır; bu betik herkesinkini
// tek seferde taşır. Tekrar çalıştırmak güvenlidir.
// Kullanım (kök dizinden): npm run checkins:migrate-visibility   — admin e-posta ve şifre sorulur.
import { collection, getDocs, writeBatch } from 'firebase/firestore';

import { openAdminSession } from './lib/admin-session.mjs';

let session;
try {
  session = await openAdminSession();
  const snapshot = await getDocs(collection(session.db, 'check_ins'));
  const legacy = snapshot.docs.filter((d) => d.get('visibility') === undefined);
  for (let i = 0; i < legacy.length; i += 400) {
    const batch = writeBatch(session.db);
    for (const d of legacy.slice(i, i + 400)) batch.update(d.ref, { visibility: 'public' });
    await batch.commit();
  }
  console.log(`✔ ${snapshot.size} check-in'den ${legacy.length} tanesi herkese açık olarak işaretlendi.`);
} catch (error) {
  console.error('✖', error.code === 'permission-denied' ? 'Yetki yok: hesap admin olmalı ve güncel kurallar yayında olmalı.' : error.message);
  process.exitCode = 1;
} finally {
  await session?.close();
}
