// firestore.rules için emülator testleri. Çalıştırma: npm test
// İstemci yazımları apps/mobile/src/services/* içindeki batch'lerle aynı şekilde yapılır.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';

import { deleteApp, initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  collectionGroup,
  connectFirestoreEmulator,
  deleteDoc,
  getDocs,
  orderBy,
  query,
  where,
  deleteField,
  doc,
  getCountFromServer,
  getDoc,
  getFirestore,
  increment,
  serverTimestamp,
  setDoc,
  terminate,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-gezgin';
const POINTS = 10;
const [fsHost, fsPort] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
const [authHost, authPort] = process.env.FIREBASE_AUTH_EMULATOR_HOST.split(':');
const apps = [];

async function signUp(name) {
  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'fake' }, `${name}-${apps.length}`);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${authHost}:${authPort}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, fsHost, Number(fsPort));
  const cred = await createUserWithEmailAndPassword(auth, `${name}-${Date.now()}@test.com`, 'secret123');
  return { uid: cred.user.uid, db };
}

// "Bearer owner" ile emülatörün REST API'si kuralları atlar (veri hazırlamak için).
async function adminSet(path, fields) {
  const res = await fetch(
    `http://${fsHost}:${fsPort}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`,
    {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: Object.fromEntries(
          Object.entries(fields).map(([k, v]) => [
            k,
            typeof v === 'number' ? { integerValue: String(v) } : { stringValue: String(v) },
          ])
        ),
      }),
    }
  );
  assert.ok(res.ok, `adminSet ${path}: ${res.status}`);
}

const newProfile = (displayName) => ({
  displayName,
  accountType: 'couple',
  totalPoints: 0,
  visitCount: 0,
  createdAt: serverTimestamp(),
});

/** apps/mobile/src/services/checkins.ts ile aynı batch; overrides ile hile denenir. */
function checkInBatch(user, { points = POINTS, writeVisit = points > 0, writeUser = true, ...overrides } = {}) {
  const ref = doc(collection(user.db, 'check_ins'));
  const batch = writeBatch(user.db);
  const data = {
    userId: user.uid,
    locationId: 'galata',
    locationName: 'Galata Kulesi',
    note: '',
    points,
    visibility: 'public',
    createdAt: serverTimestamp(),
    ...overrides,
  };
  // undefined verilen alan yazılmaz (alanın eksik olduğu durumu denemek için).
  batch.set(ref, Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)));
  if (writeUser) {
    batch.update(doc(user.db, 'users', user.uid), {
      totalPoints: increment(points),
      visitCount: increment(1),
      lastCheckInId: ref.id,
    });
  }
  if (writeVisit) {
    batch.set(doc(user.db, 'users', user.uid, 'visits', overrides.locationId ?? 'galata'), {
      lastAwardedAt: serverTimestamp(),
      checkInId: ref.id,
    });
  }
  return batch.commit();
}

function followBatch(me, targetUid, { following = true, mirror = true, remove = false } = {}) {
  const batch = writeBatch(me.db);
  const followingRef = doc(me.db, 'users', me.uid, 'following', targetUid);
  const mirrorRef = doc(me.db, 'users', targetUid, 'followers', me.uid);
  if (following) remove ? batch.delete(followingRef) : batch.set(followingRef, { createdAt: serverTimestamp() });
  if (mirror) remove ? batch.delete(mirrorRef) : batch.set(mirrorRef, { createdAt: serverTimestamp() });
  return batch.commit();
}

async function profileOf(user, uid = user.uid) {
  return (await getDoc(doc(user.db, 'users', uid))).data();
}

async function newUser(name) {
  const user = await signUp(name);
  await setDoc(doc(user.db, 'users', user.uid), newProfile(name));
  return user;
}

before(async () => {
  await adminSet('locations/galata', { name: 'Galata Kulesi', description: 'test' });
});

after(async () => {
  for (const app of apps) {
    await terminate(getFirestore(app));
    await deleteApp(app);
  }
});

describe('users', () => {
  test('sıfırdan farklı puanla profil oluşturulamaz', async () => {
    const eve = await signUp('eve');
    await assert.rejects(setDoc(doc(eve.db, 'users', eve.uid), { ...newProfile('Eve'), totalPoints: 999 }));
  });

  test('başkasının profili oluşturulamaz', async () => {
    const eve = await signUp('eve');
    await assert.rejects(setDoc(doc(eve.db, 'users', 'baska-biri'), newProfile('X')));
  });

  test('puan doğrudan değiştirilemez', async () => {
    const alice = await newUser('alice');
    await assert.rejects(updateDoc(doc(alice.db, 'users', alice.uid), { totalPoints: 500 }));
  });

  test('görünen ad değiştirilebilir', async () => {
    const alice = await newUser('alice');
    await updateDoc(doc(alice.db, 'users', alice.uid), { displayName: 'Alice & Can' });
  });
});

describe('check_ins', () => {
  test('geçerli check-in puan ve ziyaret sayısını artırır', async () => {
    const bob = await newUser('bob');
    await checkInBatch(bob);
    const p = await profileOf(bob);
    assert.equal(p.totalPoints, POINTS);
    assert.equal(p.visitCount, 1);
  });

  test('24 saat içinde aynı mekandan ikinci kez puan alınamaz, puansız check-in olur', async () => {
    const bob = await newUser('bob');
    await checkInBatch(bob);
    await assert.rejects(checkInBatch(bob), 'ikinci puanli check-in reddedilmeli');
    await checkInBatch(bob, { points: 0 });
    const p = await profileOf(bob);
    assert.equal(p.totalPoints, POINTS);
    assert.equal(p.visitCount, 2);
  });

  test('puan miktarı değiştirilemez', async () => {
    const bob = await newUser('bob');
    await assert.rejects(checkInBatch(bob, { points: 1000 }));
  });

  test('visits kaydı olmadan puanlı check-in yapılamaz', async () => {
    const bob = await newUser('bob');
    await assert.rejects(checkInBatch(bob, { writeVisit: false }));
  });

  test('sayaç güncellenmeden check-in yapılamaz', async () => {
    const bob = await newUser('bob');
    await assert.rejects(checkInBatch(bob, { writeUser: false }));
  });

  test('mevcut bir check-in ile tekrar puan toplanamaz', async () => {
    const bob = await newUser('bob');
    await checkInBatch(bob);
    const { lastCheckInId } = await profileOf(bob);
    await assert.rejects(
      updateDoc(doc(bob.db, 'users', bob.uid), {
        totalPoints: increment(POINTS),
        visitCount: increment(1),
        lastCheckInId,
      })
    );
  });

  test('yanlış mekan adı, olmayan mekan veya başkası adına check-in reddedilir', async () => {
    const bob = await newUser('bob');
    await assert.rejects(checkInBatch(bob, { locationName: 'Sahte Ad' }));
    await assert.rejects(checkInBatch(bob, { locationId: 'olmayan', writeVisit: false, points: 0 }));
    await assert.rejects(checkInBatch(bob, { userId: 'baska-biri', points: 0 }));
  });

  test('check-in tek başına silinemez; puan geri alınmalı', async () => {
    const bob = await newUser('bob');
    await checkInBatch(bob);
    const { lastCheckInId } = await profileOf(bob);
    const batch = writeBatch(bob.db);
    batch.delete(doc(bob.db, 'check_ins', lastCheckInId));
    await assert.rejects(batch.commit());
  });
});

describe('takip', () => {
  test('takip et / bırak iki tarafı birlikte günceller ve count() doğru sayar', async () => {
    const alice = await newUser('alice');
    const bob = await newUser('bob');

    await followBatch(alice, bob.uid);
    const followers = await getCountFromServer(collection(alice.db, 'users', bob.uid, 'followers'));
    const following = await getCountFromServer(collection(alice.db, 'users', alice.uid, 'following'));
    assert.equal(followers.data().count, 1);
    assert.equal(following.data().count, 1);

    await followBatch(alice, bob.uid, { remove: true });
    const after = await getCountFromServer(collection(alice.db, 'users', bob.uid, 'followers'));
    assert.equal(after.data().count, 0);
  });

  test('tek taraflı takip kaydı yazılamaz', async () => {
    const alice = await newUser('alice');
    const bob = await newUser('bob');
    await assert.rejects(followBatch(alice, bob.uid, { mirror: false }));
    await assert.rejects(followBatch(alice, bob.uid, { following: false }));
  });

  test('takip bırakılırken tek taraf silinemez', async () => {
    const alice = await newUser('alice');
    const bob = await newUser('bob');
    await followBatch(alice, bob.uid);
    await assert.rejects(followBatch(alice, bob.uid, { remove: true, mirror: false }));
  });

  test('başkası adına takipçi eklenemez, kendini takip edemezsin', async () => {
    const alice = await newUser('alice');
    const bob = await newUser('bob');
    const carol = await newUser('carol');
    await assert.rejects(
      setDoc(doc(alice.db, 'users', carol.uid, 'followers', bob.uid), { createdAt: serverTimestamp() })
    );
    await assert.rejects(followBatch(alice, alice.uid));
  });
});

describe('eski profil taşıma', () => {
  async function legacyUser() {
    const user = await signUp('legacy');
    await adminSet(`users/${user.uid}`, {
      email: 'legacy@test.com',
      accountType: 'friends',
      points: 30,
      createdAt: '2026-09-20T10:00:00.000Z',
    });
    return user;
  }

  // apps/mobile/src/services/users.ts migrateLegacyProfile ile aynı.
  function migrate(user, { totalPoints = 30, visitCount = 3, followTarget } = {}) {
    const batch = writeBatch(user.db);
    batch.update(doc(user.db, 'users', user.uid), {
      displayName: 'legacy',
      accountType: 'friends',
      totalPoints,
      visitCount,
      points: deleteField(),
      email: deleteField(),
    });
    if (followTarget) {
      batch.set(doc(user.db, 'users', followTarget, 'followers', user.uid), { createdAt: serverTimestamp() });
    }
    return batch.commit();
  }

  test('eski puanla birebir taşınır, eski takipler tamamlanır, yalnızca bir kez', async () => {
    const bob = await newUser('bob');
    const user = await legacyUser();
    await adminSet(`users/${user.uid}/following/${bob.uid}`, { createdAt: 'eski' });

    await migrate(user, { followTarget: bob.uid });
    const p = await profileOf(user);
    assert.equal(p.totalPoints, 30);
    assert.equal(p.visitCount, 3);
    assert.equal(p.email, undefined);
    assert.equal(p.points, undefined);
    const followers = await getCountFromServer(collection(user.db, 'users', bob.uid, 'followers'));
    assert.equal(followers.data().count, 1);

    await assert.rejects(migrate(user, { totalPoints: 999, visitCount: 99 }), 'ikinci tasima reddedilmeli');
  });

  test('taşıma sırasında puan şişirilemez', async () => {
    const user = await legacyUser();
    await assert.rejects(migrate(user, { totalPoints: 999 }));
    await assert.rejects(migrate(user, { visitCount: 50 }));
  });
});

describe('locations (admin)', () => {
  const validLocation = () => ({
    name: 'Moda Sahili',
    description: 'Gün batımı için.',
    district: 'Kadıköy',
    category: 'Park',
    coordinates: { latitude: 40.981, longitude: 29.026 },
    rating: 4.7,
    isFree: true,
    isSponsored: false,
    sponsorInfo: null,
  });

  async function adminUser() {
    const admin = await newUser('admin');
    await adminSet(`users/${admin.uid}`, {
      displayName: 'admin',
      accountType: 'friends',
      totalPoints: 0,
      visitCount: 0,
      role: 'admin',
    });
    return admin;
  }

  test('admin mekan ekleyebilir ve güncelleyebilir', async () => {
    const admin = await adminUser();
    await setDoc(doc(admin.db, 'locations', 'moda'), validLocation());
    await updateDoc(doc(admin.db, 'locations', 'moda'), {
      isSponsored: true,
      sponsorInfo: { name: 'Moda Kahvecisi', offer: 'Check-in yapana %10 indirim' },
    });
  });

  test('admin kapak fotoğrafı ekleyebilir, başka siteden adres reddedilir', async () => {
    const admin = await adminUser();
    const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
    const cloudName = rulesText.match(/function cloudinaryCloudName\(\) \{\s*return '([^']+)'/)[1];
    await setDoc(doc(admin.db, 'locations', 'kapakli'), {
      ...validLocation(),
      coverPhotoUrl: `https://res.cloudinary.com/${cloudName}/image/upload/v1/kapak.jpg`,
      coverPhotoCredit: 'A.Savin · FAL',
      coverPhotoSource: 'https://commons.wikimedia.org/wiki/File:Ornek.jpg',
    });
    await assert.rejects(
      setDoc(doc(admin.db, 'locations', 'kapaksiz'), {
        ...validLocation(),
        coverPhotoUrl: 'https://kotu-site.com/kapak.jpg',
      })
    );
  });

  test('normal kullanıcı mekan ekleyemez', async () => {
    const bob = await newUser('bob');
    await assert.rejects(setDoc(doc(bob.db, 'locations', 'sahte'), validLocation()));
  });

  test('geçersiz mekan verisi reddedilir', async () => {
    const admin = await adminUser();
    await assert.rejects(setDoc(doc(admin.db, 'locations', 'x1'), { ...validLocation(), rating: 9 }));
    await assert.rejects(
      setDoc(doc(admin.db, 'locations', 'x2'), {
        ...validLocation(),
        coordinates: { latitude: 200, longitude: 29 },
      })
    );
    await assert.rejects(setDoc(doc(admin.db, 'locations', 'x3'), { ...validLocation(), hack: true }));
  });

  test('kullanıcı kendine admin rolü veremez', async () => {
    const eve = await signUp('eve');
    await assert.rejects(setDoc(doc(eve.db, 'users', eve.uid), { ...newProfile('Eve'), role: 'admin' }));
    const bob = await newUser('bob');
    await assert.rejects(updateDoc(doc(bob.db, 'users', bob.uid), { role: 'admin' }));
  });
});

describe('check-in fotoğrafı', () => {
  // Kurallardaki cloudinaryCloudName() değerini okur; adı değişince test de uyum sağlar.
  const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const cloudName = rulesText.match(/function cloudinaryCloudName\(\) \{\s*return '([^']+)'/)[1];
  const valid = `https://res.cloudinary.com/${cloudName}/image/upload/v1/check-ins/abc.jpg`;

  test('kendi Cloudinary hesabımızdaki fotoğraf kabul edilir', async () => {
    const bob = await newUser('bob');
    await checkInBatch(bob, { photoUrl: valid });
  });

  test('başka site veya başka Cloudinary hesabı reddedilir', async () => {
    const bob = await newUser('bob');
    await assert.rejects(checkInBatch(bob, { photoUrl: 'https://kotu-site.com/foto.jpg', points: 0, writeVisit: false }));
    await assert.rejects(
      checkInBatch(bob, {
        photoUrl: 'https://res.cloudinary.com/baska-hesap/image/upload/x.jpg',
        points: 0,
        writeVisit: false,
      })
    );
  });
});

describe('beğeniler', () => {
  /** apps/mobile/src/services/likes.ts ile aynı batch; overrides ile hile denenir. */
  function likeBatch(user, checkInId, { remove = false, delta = remove ? -1 : 1, writeLike = true, writeCount = true, as } = {}) {
    const batch = writeBatch(user.db);
    const likeRef = doc(user.db, 'check_ins', checkInId, 'likes', as ?? user.uid);
    if (writeLike) remove ? batch.delete(likeRef) : batch.set(likeRef, { createdAt: serverTimestamp() });
    if (writeCount) batch.update(doc(user.db, 'check_ins', checkInId), { likeCount: increment(delta) });
    return batch.commit();
  }

  async function checkInOf(user) {
    await checkInBatch(user);
    return (await profileOf(user)).lastCheckInId;
  }

  test('beğen ve geri al sayacı birlikte günceller', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const id = await checkInOf(bob);

    await likeBatch(alice, id);
    assert.equal((await getDoc(doc(alice.db, 'check_ins', id))).data().likeCount, 1);
    await likeBatch(bob, id);
    assert.equal((await getDoc(doc(alice.db, 'check_ins', id))).data().likeCount, 2);

    await likeBatch(alice, id, { remove: true });
    assert.equal((await getDoc(doc(alice.db, 'check_ins', id))).data().likeCount, 1);
  });

  test('aynı check-in iki kez beğenilemez', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const id = await checkInOf(bob);
    await likeBatch(alice, id);
    await assert.rejects(likeBatch(alice, id));
  });

  test('sayaç beğenisiz değiştirilemez, birden fazla artırılamaz', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const id = await checkInOf(bob);
    await assert.rejects(likeBatch(alice, id, { writeLike: false }));
    await assert.rejects(likeBatch(alice, id, { delta: 100 }));
    await assert.rejects(likeBatch(alice, id, { writeCount: false }));
  });

  test('başkası adına beğeni eklenemez, check-in başka alanı değiştirilemez', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const id = await checkInOf(bob);
    await assert.rejects(likeBatch(alice, id, { as: bob.uid }));
    await assert.rejects(updateDoc(doc(alice.db, 'check_ins', id), { points: 999 }));
  });
});

describe('kullanıcı arama alanı (searchName)', () => {
  test('profil arama alanıyla oluşturulur ve sahibi güncelleyebilir', async () => {
    const eve = await signUp('eve');
    await setDoc(doc(eve.db, 'users', eve.uid), { ...newProfile('Ayşe'), searchName: 'ayse' });
    await updateDoc(doc(eve.db, 'users', eve.uid), { displayName: 'Ayşe & Can', searchName: 'ayse & can' });
  });

  test('çok uzun arama alanı reddedilir', async () => {
    const eve = await signUp('eve');
    await assert.rejects(
      setDoc(doc(eve.db, 'users', eve.uid), { ...newProfile('Eve'), searchName: 'x'.repeat(61) })
    );
  });

  test('admin başkasının arama alanını doldurabilir, normal kullanıcı dolduramaz', async () => {
    const target = await newUser('hedef');
    const bob = await newUser('bob');
    await assert.rejects(updateDoc(doc(bob.db, 'users', target.uid), { searchName: 'hedef' }));

    const admin = await newUser('admin');
    await adminSet(`users/${admin.uid}`, {
      displayName: 'admin', accountType: 'friends', totalPoints: 0, visitCount: 0, role: 'admin',
    });
    await updateDoc(doc(admin.db, 'users', target.uid), { searchName: 'hedef' });
    // Admin bu yolla başka alanı değiştiremez.
    await assert.rejects(updateDoc(doc(admin.db, 'users', target.uid), { totalPoints: 999 }));
  });
});

describe('kullanıcı arama sorgusu', () => {
  test('"ay" ile başlayan arama alanları bulunur', async () => {
    const a = await signUp('arama');
    await setDoc(doc(a.db, 'users', a.uid), { ...newProfile('Aydın & Ece'), searchName: 'aydin & ece' });
    const b = await signUp('arama2');
    await setDoc(doc(b.db, 'users', b.uid), { ...newProfile('Zeynep'), searchName: 'zeynep' });

    const snap = await getDocs(
      query(collection(a.db, 'users'), where('searchName', '>=', 'ay'), where('searchName', '<=', 'ay\uf8ff'), orderBy('searchName'))
    );
    const names = snap.docs.map((d) => d.get('searchName'));
    assert.ok(names.includes('aydin & ece'));
    assert.ok(!names.includes('zeynep'));
  });
});

describe('profil fotoğrafı', () => {
  const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const cloudName = rulesText.match(/function cloudinaryCloudName\(\) \{\s*return '([^']+)'/)[1];
  const photo = `https://res.cloudinary.com/${cloudName}/image/upload/v1/avatar.jpg`;

  test('sahibi kendi Cloudinary fotoğrafını ekleyip kaldırabilir', async () => {
    const bob = await newUser('bob');
    await updateDoc(doc(bob.db, 'users', bob.uid), { photoUrl: photo });
    await updateDoc(doc(bob.db, 'users', bob.uid), { photoUrl: deleteField() });
  });

  test('başka siteden fotoğraf ve başkasının fotoğrafını değiştirmek reddedilir', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await assert.rejects(updateDoc(doc(bob.db, 'users', bob.uid), { photoUrl: 'https://kotu-site.com/a.jpg' }));
    await assert.rejects(updateDoc(doc(alice.db, 'users', bob.uid), { photoUrl: photo }));
  });
});

describe('check-in silme', () => {
  /** apps/mobile/src/services/checkins.ts deleteCheckIn ile aynı batch. */
  function deleteBatch(user, checkInId, points, { pointsDelta = -points, visitDelta = -1 } = {}) {
    const batch = writeBatch(user.db);
    batch.delete(doc(user.db, 'check_ins', checkInId));
    batch.update(doc(user.db, 'users', user.uid), {
      totalPoints: increment(pointsDelta),
      visitCount: increment(visitDelta),
      lastDeletedCheckInId: checkInId,
    });
    return batch.commit();
  }

  test('kendi check-in silinince puan ve ziyaret geri alınır', async () => {
    const bob = await newUser('bob');
    await checkInBatch(bob);
    const { lastCheckInId } = await profileOf(bob);
    await deleteBatch(bob, lastCheckInId, POINTS);
    const p = await profileOf(bob);
    assert.equal(p.totalPoints, 0);
    assert.equal(p.visitCount, 0);
  });

  test('puan yanlış miktarda düşürülemez', async () => {
    const bob = await newUser('bob');
    await checkInBatch(bob);
    const { lastCheckInId } = await profileOf(bob);
    await assert.rejects(deleteBatch(bob, lastCheckInId, POINTS, { pointsDelta: 0 }));
    await assert.rejects(deleteBatch(bob, lastCheckInId, POINTS, { visitDelta: 0 }));
  });

  test('başkasının check-in silinemez', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await checkInBatch(bob);
    const { lastCheckInId } = await profileOf(bob);
    await assert.rejects(deleteBatch(alice, lastCheckInId, POINTS));
  });

  test('silip 24 saat içinde tekrar yapmak puan getirmez', async () => {
    const bob = await newUser('bob');
    await checkInBatch(bob);
    const { lastCheckInId } = await profileOf(bob);
    await deleteBatch(bob, lastCheckInId, POINTS);
    await assert.rejects(checkInBatch(bob), 'puanli tekrar reddedilmeli');
    await checkInBatch(bob, { points: 0 });
    assert.equal((await profileOf(bob)).totalPoints, 0);
  });
});

describe('gezi planları', () => {
  const trip = (uid, overrides = {}) => ({
    userId: uid,
    title: 'Boğaz turu',
    date: '2026-12-05',
    locationIds: ['galata'],
    locationNames: ['Galata Kulesi'],
    note: '',
    createdAt: serverTimestamp(),
    ...overrides,
  });

  test('sahibi plan oluşturur, okur ve siler; başkası okuyamaz', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const ref = doc(collection(bob.db, 'planned_trips'));
    await setDoc(ref, trip(bob.uid));
    assert.equal((await getDoc(ref)).data().title, 'Boğaz turu');
    await assert.rejects(getDoc(doc(alice.db, 'planned_trips', ref.id)));
    await assert.rejects(writeBatch(alice.db).delete(doc(alice.db, 'planned_trips', ref.id)).commit());
    await writeBatch(bob.db).delete(ref).commit();
  });

  test('başkası adına veya geçersiz plan reddedilir', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const ref = () => doc(collection(bob.db, 'planned_trips'));
    await assert.rejects(setDoc(ref(), trip(alice.uid)));
    await assert.rejects(setDoc(ref(), trip(bob.uid, { title: 'x' })));
    await assert.rejects(setDoc(ref(), trip(bob.uid, { date: '5 Aralık' })));
    await assert.rejects(setDoc(ref(), trip(bob.uid, { locationIds: [], locationNames: [] })));
    await assert.rejects(setDoc(ref(), trip(bob.uid, { locationNames: [] })));
    await assert.rejects(setDoc(ref(), trip(bob.uid, { role: 'admin' })));
  });
});

describe('şikâyet ve moderasyon', () => {
  const report = (reporter, checkInId, overrides = {}) => ({
    reporterId: reporter.uid,
    checkInId,
    reason: 'spam',
    createdAt: serverTimestamp(),
    ...overrides,
  });
  const reportRef = (user, checkInId) => doc(user.db, 'reports', `${checkInId}_${user.uid}`);

  async function newAdmin() {
    const admin = await newUser('admin');
    await adminSet(`users/${admin.uid}`, {
      displayName: 'admin', accountType: 'friends', totalPoints: 0, visitCount: 0, role: 'admin',
    });
    return admin;
  }

  /** apps/web/src/lib/moderation.ts removeCheckIn ile aynı batch. */
  function removeBatch(actor, ownerUid, checkInId, points, reportIds = []) {
    const batch = writeBatch(actor.db);
    batch.delete(doc(actor.db, 'check_ins', checkInId));
    batch.update(doc(actor.db, 'users', ownerUid), {
      totalPoints: increment(-points),
      visitCount: increment(-1),
      lastDeletedCheckInId: checkInId,
    });
    for (const id of reportIds) batch.delete(doc(actor.db, 'reports', id));
    return batch.commit();
  }

  test('kullanıcı başkasının paylaşımını bir kez şikâyet edebilir, kendininkini edemez', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await checkInBatch(bob);
    const { lastCheckInId } = await profileOf(bob);
    await setDoc(reportRef(alice, lastCheckInId), report(alice, lastCheckInId));
    await assert.rejects(setDoc(reportRef(alice, lastCheckInId), report(alice, lastCheckInId)), 'ikinci şikâyet');
    await assert.rejects(setDoc(reportRef(bob, lastCheckInId), report(bob, lastCheckInId)), 'kendi paylaşımı');
  });

  test('geçersiz şikâyet reddedilir, şikâyetleri normal kullanıcı okuyamaz', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await checkInBatch(bob);
    const { lastCheckInId } = await profileOf(bob);
    await assert.rejects(setDoc(reportRef(alice, lastCheckInId), report(alice, lastCheckInId, { reason: 'yok' })));
    await assert.rejects(setDoc(reportRef(alice, 'olmayan'), report(alice, 'olmayan')));
    await assert.rejects(setDoc(doc(alice.db, 'reports', 'rastgele'), report(alice, lastCheckInId)));
    await setDoc(reportRef(alice, lastCheckInId), report(alice, lastCheckInId));
    await assert.rejects(getDoc(reportRef(alice, lastCheckInId)));
    await assert.rejects(getDocs(collection(alice.db, 'reports')));
  });

  test('admin paylaşımı kaldırınca sahibinin puanı geri alınır ve şikâyet kapanır', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const admin = await newAdmin();
    await checkInBatch(bob);
    const { lastCheckInId } = await profileOf(bob);
    await setDoc(reportRef(alice, lastCheckInId), report(alice, lastCheckInId));
    assert.ok((await getDocs(collection(admin.db, 'reports'))).size >= 1);

    await removeBatch(admin, bob.uid, lastCheckInId, POINTS, [`${lastCheckInId}_${alice.uid}`]);
    const after = await profileOf(bob);
    assert.equal(after.totalPoints, 0);
    assert.equal(after.visitCount, 0);
    assert.equal((await getDoc(doc(admin.db, 'reports', `${lastCheckInId}_${alice.uid}`))).exists(), false);
  });

  test('admin puanı yanlış düşüremez, normal kullanıcı başkasının paylaşımını kaldıramaz', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const admin = await newAdmin();
    await checkInBatch(bob);
    const { lastCheckInId } = await profileOf(bob);
    await assert.rejects(removeBatch(admin, bob.uid, lastCheckInId, POINTS + 5));
    await assert.rejects(removeBatch(alice, bob.uid, lastCheckInId, POINTS));
  });
});

describe('mekan önerileri ve oylama', () => {
  const suggestion = (user, name, overrides = {}) => ({
    userId: user.uid,
    userName: name,
    name: 'Kuzguncuk Bostanı',
    district: 'Üsküdar',
    category: 'Park',
    description: 'Mahalle bostanı',
    status: 'pending',
    voteCount: 0,
    createdAt: serverTimestamp(),
    ...overrides,
  });

  async function suggest(user, name) {
    const ref = doc(collection(user.db, 'suggested_locations'));
    await setDoc(ref, suggestion(user, name));
    return ref.id;
  }

  /** apps/mobile/src/services/suggestions.ts ile aynı batch; overrides ile hile denenir. */
  function voteBatch(user, id, { remove = false, delta = remove ? -1 : 1, writeVote = true, writeCount = true } = {}) {
    const batch = writeBatch(user.db);
    const voteRef = doc(user.db, 'suggested_locations', id, 'votes', user.uid);
    if (writeVote) remove ? batch.delete(voteRef) : batch.set(voteRef, { createdAt: serverTimestamp() });
    if (writeCount) batch.update(doc(user.db, 'suggested_locations', id), { voteCount: increment(delta) });
    return batch.commit();
  }

  const votes = async (user, id) =>
    (await getDoc(doc(user.db, 'suggested_locations', id))).data().voteCount;

  test('kullanıcı öneri oluşturur, başkaları okuyabilir', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const id = await suggest(bob, 'bob');
    assert.equal((await getDoc(doc(alice.db, 'suggested_locations', id))).data().name, 'Kuzguncuk Bostanı');
  });

  test('geçersiz veya hileli öneri reddedilir', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const ref = () => doc(collection(bob.db, 'suggested_locations'));
    await assert.rejects(setDoc(ref(), suggestion(alice, 'alice')), 'başkası adına');
    await assert.rejects(setDoc(ref(), suggestion(bob, 'sahte ad')), 'yanlış ad');
    await assert.rejects(setDoc(ref(), suggestion(bob, 'bob', { voteCount: 50 })), 'hazır oy');
    await assert.rejects(setDoc(ref(), suggestion(bob, 'bob', { status: 'approved' })), 'kendi onayı');
    await assert.rejects(setDoc(ref(), suggestion(bob, 'bob', { category: 'Yok' })), 'kategori');
    await assert.rejects(setDoc(ref(), suggestion(bob, 'bob', { name: 'x' })), 'kısa ad');
  });

  test('oy ver ve geri al sayacı birlikte günceller', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const id = await suggest(bob, 'bob');
    await voteBatch(alice, id);
    assert.equal(await votes(alice, id), 1);
    await voteBatch(alice, id, { remove: true });
    assert.equal(await votes(alice, id), 0);
  });

  test('iki kez, kendi önerisine veya sayaç şişirerek oy verilemez', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const id = await suggest(bob, 'bob');
    await assert.rejects(voteBatch(bob, id), 'kendi önerisi');
    await assert.rejects(voteBatch(alice, id, { delta: 5 }), 'fazla artış');
    await assert.rejects(voteBatch(alice, id, { writeVote: false }), 'oysuz sayaç');
    await assert.rejects(voteBatch(alice, id, { writeCount: false }), 'sayaçsız oy');
    await voteBatch(alice, id);
    await assert.rejects(voteBatch(alice, id), 'ikinci oy');
  });

  test('yalnızca sahibi bekleyen önerisini silebilir', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const id = await suggest(bob, 'bob');
    await assert.rejects(writeBatch(alice.db).delete(doc(alice.db, 'suggested_locations', id)).commit());
    await writeBatch(bob.db).delete(doc(bob.db, 'suggested_locations', id)).commit();
  });
});

describe('kullanıcı engelleme', () => {
  /** apps/mobile/src/services/blocks.ts ile aynı batch: engeller ve iki yöndeki takibi kaldırır. */
  function blockBatch(me, targetUid) {
    const batch = writeBatch(me.db);
    batch.set(doc(me.db, 'users', me.uid, 'blocked', targetUid), { createdAt: serverTimestamp() });
    batch.delete(doc(me.db, 'users', me.uid, 'following', targetUid));
    batch.delete(doc(me.db, 'users', targetUid, 'followers', me.uid));
    batch.delete(doc(me.db, 'users', targetUid, 'following', me.uid));
    batch.delete(doc(me.db, 'users', me.uid, 'followers', targetUid));
    return batch.commit();
  }

  const unblock = (me, targetUid) =>
    writeBatch(me.db).delete(doc(me.db, 'users', me.uid, 'blocked', targetUid)).commit();

  const followerCount = async (user, uid) =>
    (await getCountFromServer(collection(user.db, 'users', uid, 'followers'))).data().count;

  test('engelleme iki yöndeki takibi kaldırır', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await followBatch(alice, bob.uid);
    await followBatch(bob, alice.uid);
    await blockBatch(bob, alice.uid);
    assert.equal(await followerCount(bob, bob.uid), 0);
    assert.equal(await followerCount(bob, alice.uid), 0);
  });

  test('engellenen kişi engelleyeni takip edemez, engel kalkınca edebilir', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await blockBatch(bob, alice.uid);
    await assert.rejects(followBatch(alice, bob.uid), 'engellenen');
    await assert.rejects(followBatch(bob, alice.uid), 'engelleyen');
    await unblock(bob, alice.uid);
    await followBatch(alice, bob.uid);
  });

  test('engel listesi özeldir; başkası adına ve kendini engelleme reddedilir', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await blockBatch(bob, alice.uid);
    assert.equal((await getDoc(doc(bob.db, 'users', bob.uid, 'blocked', alice.uid))).exists(), true);
    await assert.rejects(getDoc(doc(alice.db, 'users', bob.uid, 'blocked', alice.uid)));
    await assert.rejects(unblock({ ...alice, uid: bob.uid }, alice.uid), 'başkasının engelini kaldırma');
    await assert.rejects(setDoc(doc(alice.db, 'users', bob.uid, 'blocked', 'x'), { createdAt: serverTimestamp() }));
    await assert.rejects(setDoc(doc(bob.db, 'users', bob.uid, 'blocked', bob.uid), { createdAt: serverTimestamp() }));
  });

  test('üçüncü kişi başkasının takip kaydını silemez', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const carol = await newUser('carol');
    await followBatch(alice, bob.uid);
    const batch = writeBatch(carol.db);
    batch.delete(doc(carol.db, 'users', alice.uid, 'following', bob.uid));
    batch.delete(doc(carol.db, 'users', bob.uid, 'followers', alice.uid));
    await assert.rejects(batch.commit());
  });
});

describe('bildirimler', () => {
  const notification = (actor, actorName, overrides = {}) => ({
    type: 'follow',
    actorId: actor.uid,
    actorName,
    targetId: '',
    targetName: '',
    read: false,
    createdAt: serverTimestamp(),
    ...overrides,
  });
  const inbox = (user, ownerUid, id) => doc(user.db, 'users', ownerUid, 'notifications', id);

  /** apps/mobile/src/services/follows.ts ile aynı batch. */
  function followWithNotice(me, name, targetUid) {
    const batch = writeBatch(me.db);
    batch.set(doc(me.db, 'users', me.uid, 'following', targetUid), { createdAt: serverTimestamp() });
    batch.set(doc(me.db, 'users', targetUid, 'followers', me.uid), { createdAt: serverTimestamp() });
    batch.set(inbox(me, targetUid, `follow_${me.uid}`), notification(me, name));
    return batch.commit();
  }

  function unfollowWithNotice(me, targetUid) {
    const batch = writeBatch(me.db);
    batch.delete(doc(me.db, 'users', me.uid, 'following', targetUid));
    batch.delete(doc(me.db, 'users', targetUid, 'followers', me.uid));
    batch.delete(inbox(me, targetUid, `follow_${me.uid}`));
    return batch.commit();
  }

  /** apps/mobile/src/services/checkins.ts ile aynı batch. */
  function taggedCheckIn(user, name, taggedIds, { notify = taggedIds, points = 0 } = {}) {
    const ref = doc(collection(user.db, 'check_ins'));
    const batch = writeBatch(user.db);
    batch.set(ref, {
      userId: user.uid, locationId: 'galata', locationName: 'Galata Kulesi', note: '', points,
      taggedUserIds: taggedIds, visibility: 'public', createdAt: serverTimestamp(),
    });
    batch.update(doc(user.db, 'users', user.uid), {
      totalPoints: increment(points), visitCount: increment(1), lastCheckInId: ref.id,
    });
    if (points > 0) {
      batch.set(doc(user.db, 'users', user.uid, 'visits', 'galata'), {
        lastAwardedAt: serverTimestamp(),
        checkInId: ref.id,
      });
    }
    for (const id of notify) {
      batch.set(inbox(user, id, `tag_${ref.id}`), notification(user, name, {
        type: 'tag', targetId: ref.id, targetName: 'Galata Kulesi',
      }));
    }
    return batch.commit();
  }

  async function newAdmin() {
    const admin = await newUser('admin');
    await adminSet(`users/${admin.uid}`, {
      displayName: 'admin', accountType: 'friends', totalPoints: 0, visitCount: 0, role: 'admin',
    });
    return admin;
  }

  test('takip bildirimi yazılır, yalnızca sahibi okur, takip bırakılınca kalkar, tekrar takip olur', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await followWithNotice(alice, 'alice', bob.uid);
    const id = `follow_${alice.uid}`;
    assert.equal((await getDoc(inbox(bob, bob.uid, id))).data().actorName, 'alice');
    await assert.rejects(getDoc(inbox(alice, bob.uid, id)));
    await unfollowWithNotice(alice, bob.uid);
    assert.equal((await getDoc(inbox(bob, bob.uid, id))).exists(), false);
    await followWithNotice(alice, 'alice', bob.uid);
  });

  test('sahte bildirim yazılamaz', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const id = `follow_${alice.uid}`;
    await assert.rejects(setDoc(inbox(alice, bob.uid, id), notification(alice, 'alice')), 'takip etmeden');
    await assert.rejects(followWithNotice(alice, 'sahte ad', bob.uid), 'yanlış ad');
    await assert.rejects(setDoc(inbox(alice, bob.uid, 'suggestion_x'), notification(alice, 'alice', {
      type: 'suggestion_approved', targetId: 'x', targetName: 'x',
    })), 'admin olmadan onay');
  });

  test('sahibi okundu yapar, başka alanı değiştiremez', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await followWithNotice(alice, 'alice', bob.uid);
    const ref = inbox(bob, bob.uid, `follow_${alice.uid}`);
    await assert.rejects(updateDoc(ref, { actorName: 'değişti' }));
    await updateDoc(ref, { read: true });
  });

  test('takip edilen 5 kişi etiketlenir; takip edilmeyen veya 6. kişi reddedilir', async () => {
    const bob = await newUser('bob');
    const friends = [];
    for (let i = 0; i < 5; i++) {
      const friend = await newUser(`arkadas${i}`);
      await followBatch(bob, friend.uid);
      friends.push(friend.uid);
    }
    const stranger = await newUser('yabanci');
    // Puanlı check-in en çok kural okuması yapan durum; Firestore'un istek sınırına takılmamalı.
    await taggedCheckIn(bob, 'bob', friends, { points: POINTS });
    await assert.rejects(taggedCheckIn(bob, 'bob', [stranger.uid]), 'takip edilmeyen');
    await assert.rejects(taggedCheckIn(bob, 'bob', [...friends, stranger.uid], { notify: [] }), '6 kişi');
  });

  test('admin öneriyi onaylar ve sahibine bildirim gider; normal kullanıcı onaylayamaz', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const admin = await newAdmin();
    const ref = doc(collection(bob.db, 'suggested_locations'));
    await setDoc(ref, {
      userId: bob.uid, userName: 'bob', name: 'Bostan', district: 'Üsküdar', category: 'Park',
      description: '', status: 'pending', voteCount: 0, createdAt: serverTimestamp(),
    });
    await assert.rejects(updateDoc(doc(alice.db, 'suggested_locations', ref.id), { status: 'approved' }));

    const batch = writeBatch(admin.db);
    batch.update(doc(admin.db, 'suggested_locations', ref.id), { status: 'approved' });
    batch.set(inbox(admin, bob.uid, `suggestion_${ref.id}`), notification(admin, 'admin', {
      type: 'suggestion_approved', targetId: ref.id, targetName: 'Bostan',
    }));
    await batch.commit();
    assert.equal((await getDoc(inbox(bob, bob.uid, `suggestion_${ref.id}`))).data().type, 'suggestion_approved');
  });

  test('duyuruyu yalnızca admin sponsorlu mekan için yazar, herkes okur', async () => {
    const bob = await newUser('bob');
    const admin = await newAdmin();
    await adminSet('locations/sponsorlu', { name: 'Sponsor Kafe', description: 'x' });
    const announcement = (overrides = {}) => ({
      title: 'Kampanya', body: 'Bu hafta indirim', locationId: 'sponsorlu', locationName: 'Sponsor Kafe',
      createdAt: serverTimestamp(), ...overrides,
    });
    await assert.rejects(setDoc(doc(collection(admin.db, 'announcements')), announcement()), 'sponsorlu değil');
    await updateDoc(doc(admin.db, 'locations', 'sponsorlu'), { isSponsored: true });
    const ref = doc(collection(admin.db, 'announcements'));
    await setDoc(ref, announcement());
    assert.equal((await getDoc(doc(bob.db, 'announcements', ref.id))).data().title, 'Kampanya');
    await assert.rejects(setDoc(doc(collection(bob.db, 'announcements')), announcement()), 'normal kullanıcı');
  });
});

// ---------------------------------------------------------------- Sprint 8

const notice = (actor, actorName, type, targetId, targetName) => ({
  type, actorId: actor.uid, actorName, targetId, targetName, read: false, createdAt: serverTimestamp(),
});
const inboxOf = (user, ownerUid, id) => doc(user.db, 'users', ownerUid, 'notifications', id);

describe('gezi davetleri', () => {
  const tripData = (uid, invitedIds, overrides = {}) => ({
    userId: uid, title: 'Boğaz turu', date: '2026-12-20', locationIds: ['galata'],
    locationNames: ['Galata Kulesi'], note: '', invitedIds, memberIds: [], createdAt: serverTimestamp(),
    ...overrides,
  });

  /** apps/mobile/src/services/trips.ts createPlannedTrip ile aynı batch. */
  async function createTrip(owner, name, invitedIds, { notify = invitedIds, ...overrides } = {}) {
    const ref = doc(collection(owner.db, 'planned_trips'));
    const batch = writeBatch(owner.db);
    batch.set(ref, tripData(owner.uid, invitedIds, overrides));
    for (const id of notify) {
      batch.set(inboxOf(owner, id, `trip_${ref.id}`), notice(owner, name, 'trip_invite', ref.id, 'Boğaz turu'));
    }
    await batch.commit();
    return ref.id;
  }

  /** respondToTripInvite ile aynı batch. */
  function respond(user, name, tripId, ownerUid, accept) {
    const batch = writeBatch(user.db);
    batch.update(doc(user.db, 'planned_trips', tripId), {
      invitedIds: arrayRemove(user.uid),
      ...(accept ? { memberIds: arrayUnion(user.uid) } : {}),
    });
    if (accept) {
      batch.set(
        inboxOf(user, ownerUid, `tripjoin_${tripId}_${user.uid}`),
        notice(user, name, 'trip_joined', tripId, 'Boğaz turu')
      );
    }
    return batch.commit();
  }

  async function ownerWithFriends(count) {
    const owner = await newUser('owner');
    const friends = [];
    for (let i = 0; i < count; i++) {
      const friend = await newUser(`friend${i}`);
      await followBatch(owner, friend.uid);
      friends.push(friend);
    }
    return { owner, friends };
  }

  test('takip edilen kişiler davet edilir; davetli planı ve bildirimi görür, başkası göremez', async () => {
    const { owner, friends: [ayse, can] } = await ownerWithFriends(2);
    const stranger = await newUser('stranger');
    const tripId = await createTrip(owner, 'owner', [ayse.uid, can.uid]);

    assert.equal((await getDoc(doc(ayse.db, 'planned_trips', tripId))).data().title, 'Boğaz turu');
    const invites = await getDocs(
      query(collection(ayse.db, 'planned_trips'), where('invitedIds', 'array-contains', ayse.uid))
    );
    assert.equal(invites.size, 1);
    assert.equal((await getDoc(inboxOf(ayse, ayse.uid, `trip_${tripId}`))).data().type, 'trip_invite');
    await assert.rejects(getDoc(doc(stranger.db, 'planned_trips', tripId)));
  });

  test('en fazla 5 davetli bildirimleriyle tek batch\'te yazılabilir', async () => {
    const { owner, friends } = await ownerWithFriends(6);
    await createTrip(owner, 'owner', friends.slice(0, 5).map((f) => f.uid));
    await assert.rejects(createTrip(owner, 'owner', friends.map((f) => f.uid)), '6 davetli');
  });

  test('takip edilmeyen, kendisi, tekrarlanan davetli veya hazır katılımcı reddedilir', async () => {
    const { owner, friends: [ayse] } = await ownerWithFriends(1);
    const stranger = await newUser('stranger');
    await assert.rejects(createTrip(owner, 'owner', [stranger.uid]), 'takip edilmiyor');
    await assert.rejects(createTrip(owner, 'owner', [owner.uid], { notify: [] }), 'kendisi');
    await assert.rejects(createTrip(owner, 'owner', [ayse.uid, ayse.uid], { notify: [ayse.uid] }), 'tekrar');
    await assert.rejects(createTrip(owner, 'owner', [], { memberIds: [ayse.uid] }), 'hazır katılımcı');
  });

  test('davet bildirimi yalnızca yeni planın davetlisine gider', async () => {
    const { owner, friends: [ayse, can] } = await ownerWithFriends(2);
    await assert.rejects(createTrip(owner, 'owner', [ayse.uid], { notify: [ayse.uid, can.uid] }), 'davetsiz bildirim');
    const tripId = await createTrip(owner, 'owner', [ayse.uid]);
    // Plan oluştuktan sonra bildirimle davet spamı yapılamaz.
    await assert.rejects(
      setDoc(inboxOf(owner, can.uid, `trip_${tripId}`), notice(owner, 'owner', 'trip_invite', tripId, 'Boğaz turu'))
    );
  });

  test('davetli kabul eder: katılanlara geçer, sahibine bildirim gider', async () => {
    const { owner, friends: [ayse, can] } = await ownerWithFriends(2);
    const tripId = await createTrip(owner, 'owner', [ayse.uid, can.uid]);
    await respond(ayse, 'friend0', tripId, owner.uid, true);
    const data = (await getDoc(doc(owner.db, 'planned_trips', tripId))).data();
    assert.deepEqual(data.memberIds, [ayse.uid]);
    assert.deepEqual(data.invitedIds, [can.uid]);
    assert.equal((await getDoc(inboxOf(owner, owner.uid, `tripjoin_${tripId}_${ayse.uid}`))).data().type, 'trip_joined');
    const joined = await getDocs(
      query(collection(ayse.db, 'planned_trips'), where('memberIds', 'array-contains', ayse.uid))
    );
    assert.equal(joined.size, 1);
  });

  test('reddeden yalnızca davetliler listesinden çıkar', async () => {
    const { owner, friends: [ayse] } = await ownerWithFriends(1);
    const tripId = await createTrip(owner, 'owner', [ayse.uid]);
    await respond(ayse, 'friend0', tripId, owner.uid, false);
    const data = (await getDoc(doc(owner.db, 'planned_trips', tripId))).data();
    assert.deepEqual(data.invitedIds, []);
    assert.deepEqual(data.memberIds, []);
    await assert.rejects(getDoc(doc(ayse.db, 'planned_trips', tripId)), 'artık göremez');
  });

  test('davetsiz kişi katılamaz, davetli başkasını ekleyemez veya başkasının davetini silemez', async () => {
    const { owner, friends: [ayse, can] } = await ownerWithFriends(2);
    const stranger = await newUser('stranger');
    const tripId = await createTrip(owner, 'owner', [ayse.uid, can.uid]);
    await assert.rejects(
      updateDoc(doc(stranger.db, 'planned_trips', tripId), { memberIds: arrayUnion(stranger.uid) })
    );
    await assert.rejects(
      updateDoc(doc(ayse.db, 'planned_trips', tripId), {
        invitedIds: arrayRemove(ayse.uid),
        memberIds: arrayUnion(ayse.uid, stranger.uid),
      })
    );
    await assert.rejects(
      updateDoc(doc(ayse.db, 'planned_trips', tripId), { invitedIds: arrayRemove(can.uid) })
    );
    await assert.rejects(
      updateDoc(doc(ayse.db, 'planned_trips', tripId), { invitedIds: arrayRemove(ayse.uid), title: 'Benim' })
    );
  });

  test('katılan ayrılabilir, başkasını çıkaramaz; katılmayan katılım bildirimi uyduramaz', async () => {
    const { owner, friends: [ayse, can] } = await ownerWithFriends(2);
    const tripId = await createTrip(owner, 'owner', [ayse.uid, can.uid]);
    await respond(ayse, 'friend0', tripId, owner.uid, true);
    await respond(can, 'friend1', tripId, owner.uid, true);
    await assert.rejects(updateDoc(doc(ayse.db, 'planned_trips', tripId), { memberIds: arrayRemove(can.uid) }));
    await updateDoc(doc(ayse.db, 'planned_trips', tripId), { memberIds: arrayRemove(ayse.uid) });
    assert.deepEqual((await getDoc(doc(owner.db, 'planned_trips', tripId))).data().memberIds, [can.uid]);

    const stranger = await newUser('stranger');
    await assert.rejects(
      setDoc(
        inboxOf(stranger, owner.uid, `tripjoin_${tripId}_${stranger.uid}`),
        notice(stranger, 'stranger', 'trip_joined', tripId, 'Boğaz turu')
      )
    );
  });

  test('davetsiz eski planlar çalışmaya devam eder', async () => {
    const bob = await newUser('bob');
    const ref = doc(collection(bob.db, 'planned_trips'));
    const { invitedIds, memberIds, ...legacy } = tripData(bob.uid, []);
    await setDoc(ref, legacy);
    const own = await getDocs(query(collection(bob.db, 'planned_trips'), where('userId', '==', bob.uid)));
    assert.equal(own.size, 1);
  });
});

describe('mekan daveti (buraya gidelim)', () => {
  const today = () => {
    const d = new Date();
    return String(d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate());
  };
  const placeInvite = (actor, targetUid, { day = today(), name = 'Galata Kulesi' } = {}) =>
    setDoc(
      inboxOf(actor, targetUid, `place_galata_${actor.uid}_${day}`),
      notice(actor, 'bob', 'place_invite', 'galata', name)
    );

  test('takip edilen kişiye günde bir kez davet gönderilir', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await followBatch(bob, alice.uid);
    await placeInvite(bob, alice.uid);
    assert.equal((await getDoc(inboxOf(alice, alice.uid, `place_galata_${bob.uid}_${today()}`))).data().targetName, 'Galata Kulesi');
    await assert.rejects(placeInvite(bob, alice.uid), 'aynı gün ikinci davet');
  });

  test('takip edilmeyene, yanlış mekan adıyla veya başka bir günün id\'siyle davet gönderilemez', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const stranger = await newUser('stranger');
    await followBatch(bob, alice.uid);
    await assert.rejects(placeInvite(bob, stranger.uid), 'takip edilmiyor');
    await assert.rejects(placeInvite(bob, alice.uid, { name: 'Sahte Mekan' }), 'ad uyuşmuyor');
    await assert.rejects(placeInvite(bob, alice.uid, { day: '20990101' }), 'gün uyuşmuyor');
  });
});

describe('yorumlar', () => {
  async function postOf(owner) {
    await checkInBatch(owner, { points: 0 });
    return (await profileOf(owner)).lastCheckInId;
  }

  /** apps/mobile/src/services/comments.ts addComment ile aynı batch. */
  async function comment(user, name, checkInId, ownerUid, { text = 'Harika!', counter = true, notify = true, userName = name } = {}) {
    const ref = doc(collection(user.db, 'check_ins', checkInId, 'comments'));
    const batch = writeBatch(user.db);
    batch.set(ref, { userId: user.uid, userName, text, createdAt: serverTimestamp() });
    if (counter) {
      batch.update(doc(user.db, 'check_ins', checkInId), { commentCount: increment(1), lastCommentId: ref.id });
    }
    if (notify && ownerUid !== user.uid) {
      batch.set(inboxOf(user, ownerUid, `comment_${ref.id}`), notice(user, name, 'comment', checkInId, 'Galata Kulesi'));
    }
    await batch.commit();
    return ref.id;
  }

  function removeComment(user, checkInId, commentId, { counter = true } = {}) {
    const batch = writeBatch(user.db);
    batch.delete(doc(user.db, 'check_ins', checkInId, 'comments', commentId));
    if (counter) {
      batch.update(doc(user.db, 'check_ins', checkInId), { commentCount: increment(-1), lastCommentId: commentId });
    }
    return batch.commit();
  }

  test('yorum sayacı artırır ve paylaşım sahibine bildirim gider', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const post = await postOf(bob);
    const id = await comment(alice, 'alice', post, bob.uid);
    assert.equal((await getDoc(doc(bob.db, 'check_ins', post))).data().commentCount, 1);
    assert.equal((await getDoc(inboxOf(bob, bob.uid, `comment_${id}`))).data().type, 'comment');
    await comment(bob, 'bob', post, bob.uid); // kendi paylaşımına, bildirimsiz
    assert.equal((await getDoc(doc(bob.db, 'check_ins', post))).data().commentCount, 2);
  });

  test('sayaçsız, başkası adına, boş veya çok uzun yorum reddedilir', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const post = await postOf(bob);
    await assert.rejects(comment(alice, 'alice', post, bob.uid, { counter: false }), 'sayaç yok');
    await assert.rejects(comment(alice, 'alice', post, bob.uid, { userName: 'bob' }), 'sahte ad');
    await assert.rejects(comment(alice, 'alice', post, bob.uid, { text: '   ' }), 'boş');
    await assert.rejects(comment(alice, 'alice', post, bob.uid, { text: 'x'.repeat(301) }), 'uzun');
  });

  test('sayaç yorum olmadan veya ikişer artırılamaz', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const post = await postOf(bob);
    await assert.rejects(
      updateDoc(doc(alice.db, 'check_ins', post), { commentCount: increment(1), lastCommentId: 'yok' })
    );
    const ref = doc(collection(alice.db, 'check_ins', post, 'comments'));
    const batch = writeBatch(alice.db);
    batch.set(ref, { userId: alice.uid, userName: 'alice', text: 'x', createdAt: serverTimestamp() });
    batch.update(doc(alice.db, 'check_ins', post), { commentCount: increment(2), lastCommentId: ref.id });
    await assert.rejects(batch.commit());
  });

  test('engelleyen kişinin paylaşımına yorum yapılamaz', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const post = await postOf(bob);
    await setDoc(doc(bob.db, 'users', bob.uid, 'blocked', alice.uid), { createdAt: serverTimestamp() });
    await assert.rejects(comment(alice, 'alice', post, bob.uid));
  });

  test('yorumu yazan ve paylaşım sahibi siler, üçüncü kişi silemez', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const eve = await newUser('eve');
    const post = await postOf(bob);
    const first = await comment(alice, 'alice', post, bob.uid);
    const second = await comment(alice, 'alice', post, bob.uid);
    await assert.rejects(removeComment(eve, post, first), 'üçüncü kişi');
    await assert.rejects(removeComment(alice, post, first, { counter: false }), 'sayaçsız silme');
    await removeComment(alice, post, first);
    await removeComment(bob, post, second);
    assert.equal((await getDoc(doc(bob.db, 'check_ins', post))).data().commentCount, 0);
  });

  test('başkasının yorumu için bildirim uydurulamaz', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const eve = await newUser('eve');
    const post = await postOf(bob);
    const id = await comment(alice, 'alice', post, bob.uid, { notify: false });
    await assert.rejects(
      setDoc(inboxOf(eve, bob.uid, `comment_${id}`), notice(eve, 'eve', 'comment', post, 'Galata Kulesi'))
    );
  });
});

describe('rozetler', () => {
  const DAY = 24 * 60 * 60 * 1000;

  /** Kuralları atlayarak alan türlerini açıkça vererek belge yazar. */
  async function rawSet(path, fields) {
    const res = await fetch(
      `http://${fsHost}:${fsPort}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`,
      {
        method: 'PATCH',
        headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      }
    );
    assert.ok(res.ok, `rawSet ${path}: ${res.status}`);
  }

  /** Mekan ve (puanlı ziyaret yapılmış gibi) visits kaydı. */
  async function visitedPlace(user, id, category, district) {
    await adminSet(`locations/${id}`, { name: id, description: 'x', category, district });
    await rawSet(`users/${user.uid}/visits/${id}`, {
      lastAwardedAt: { timestampValue: new Date().toISOString() },
      checkInId: { stringValue: 'eski' },
    });
    return id;
  }

  /** Geçmiş tarihli check-in (kuralları atlayarak). */
  async function pastCheckIn(user, id, locationId, time) {
    await rawSet(`check_ins/${id}`, {
      userId: { stringValue: user.uid },
      locationId: { stringValue: locationId },
      locationName: { stringValue: locationId },
      note: { stringValue: '' },
      points: { integerValue: '0' },
      createdAt: { timestampValue: new Date(time).toISOString() },
    });
    return id;
  }

  const BADGE_BONUS = 25;
  /** apps/mobile/src/services/badges.ts claimNewBadges ile aynı batch: rozet + bonus puan. */
  const award = (user, badgeId, evidence, { ownerUid = user.uid, bonus = BADGE_BONUS, withBonus = true } = {}) => {
    const batch = writeBatch(user.db);
    batch.set(doc(user.db, 'users', ownerUid, 'badges', badgeId), { evidence, earnedAt: serverTimestamp() });
    if (withBonus) {
      batch.update(doc(user.db, 'users', ownerUid), { totalPoints: increment(bonus), lastBadgeId: badgeId });
    }
    return batch.commit();
  };

  test('İlk Adım ilk check-in\'den sonra alınır, önce alınamaz; başkası adına yazılamaz', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    await assert.rejects(award(bob, 'ilk-adim', []), 'henüz check-in yok');
    await checkInBatch(bob);
    await assert.rejects(award(alice, 'ilk-adim', [], { ownerUid: bob.uid }), 'başkası adına');
    await award(bob, 'ilk-adim', []);
    assert.ok((await getDoc(doc(alice.db, 'users', bob.uid, 'badges', 'ilk-adim'))).exists(), 'herkes görür');
  });

  test('rozet değiştirilemez, silinemez, bilinmeyen rozet yazılamaz', async () => {
    const bob = await newUser('bob');
    await checkInBatch(bob);
    await award(bob, 'ilk-adim', []);
    await assert.rejects(updateDoc(doc(bob.db, 'users', bob.uid, 'badges', 'ilk-adim'), { evidence: ['x'] }));
    await assert.rejects(writeBatch(bob.db).delete(doc(bob.db, 'users', bob.uid, 'badges', 'ilk-adim')).commit());
    await assert.rejects(award(bob, 'efsane', []));
  });

  test('Kaşif: 5 farklı ziyaret edilmiş mekan; uydurma ya da tekrar kanıt reddedilir', async () => {
    const bob = await newUser('bob');
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push(await visitedPlace(bob, `${bob.uid}-k${i}`, 'Park', 'Fatih'));
    await assert.rejects(award(bob, 'kasif', [...ids.slice(0, 4), 'hic-gidilmedi']), 'ziyaret yok');
    await assert.rejects(award(bob, 'kasif', [...ids.slice(0, 4), ids[0]]), 'tekrar');
    await award(bob, 'kasif', ids);
  });

  test('Müze Kurdu: üç mekan da müze olmalı', async () => {
    const bob = await newUser('bob');
    const m = [];
    for (let i = 0; i < 3; i++) m.push(await visitedPlace(bob, `${bob.uid}-m${i}`, 'Müze', 'Beyoğlu'));
    const park = await visitedPlace(bob, `${bob.uid}-p`, 'Park', 'Beyoğlu');
    await assert.rejects(award(bob, 'muze', [m[0], m[1], park]));
    await award(bob, 'muze', m);
  });

  test('Semt Semt: üç farklı ilçe', async () => {
    const bob = await newUser('bob');
    const a = await visitedPlace(bob, `${bob.uid}-a`, 'Park', 'Fatih');
    const b = await visitedPlace(bob, `${bob.uid}-b`, 'Park', 'Fatih');
    const c = await visitedPlace(bob, `${bob.uid}-c`, 'Park', 'Kadıköy');
    const d = await visitedPlace(bob, `${bob.uid}-d`, 'Park', 'Sarıyer');
    await assert.rejects(award(bob, 'semt-semt', [a, b, c]), 'aynı ilçe');
    await award(bob, 'semt-semt', [a, c, d]);
  });

  test('Üç Gün Üst Üste: ardışık günler; boşluk ya da başkasının check-in\'i reddedilir', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    const base = Date.UTC(2026, 10, 10, 12);
    const d1 = await pastCheckIn(bob, `${bob.uid}-s1`, 'galata', base);
    const d2 = await pastCheckIn(bob, `${bob.uid}-s2`, 'galata', base + DAY);
    const d3 = await pastCheckIn(bob, `${bob.uid}-s3`, 'galata', base + 2 * DAY);
    const gap = await pastCheckIn(bob, `${bob.uid}-s4`, 'galata', base + 4 * DAY);
    const other = await pastCheckIn(alice, `${alice.uid}-s3`, 'galata', base + 2 * DAY);
    await assert.rejects(award(bob, 'seri', [d1, d2, gap]), 'boşluk');
    await assert.rejects(award(bob, 'seri', [d1, d2, other]), 'başkasının');
    await award(bob, 'seri', [d1, d2, d3]);
  });

  test('Maraton: aynı gün üç farklı ilçe', async () => {
    const bob = await newUser('bob');
    const base = Date.UTC(2026, 10, 10, 9);
    for (const [id, district] of [['ma', 'Fatih'], ['mb', 'Beşiktaş'], ['mc', 'Üsküdar']]) {
      await adminSet(`locations/${bob.uid}-${id}`, { name: id, description: 'x', district });
    }
    const a = await pastCheckIn(bob, `${bob.uid}-c1`, `${bob.uid}-ma`, base);
    const b = await pastCheckIn(bob, `${bob.uid}-c2`, `${bob.uid}-mb`, base + 2 * 60 * 60 * 1000);
    const c = await pastCheckIn(bob, `${bob.uid}-c3`, `${bob.uid}-mc`, base + 5 * 60 * 60 * 1000);
    const nextDay = await pastCheckIn(bob, `${bob.uid}-c4`, `${bob.uid}-mc`, base + DAY);
    await assert.rejects(award(bob, 'maraton', [a, b, nextDay]), 'farklı gün');
    await award(bob, 'maraton', [a, b, c]);
  });

  test('Yüz Puan ve Sosyal Gezgin', async () => {
    const bob = await newUser('bob');
    await assert.rejects(award(bob, 'yuz-puan', []));
    const friends = [];
    for (let i = 0; i < 5; i++) {
      const friend = await newUser(`f${i}`);
      await followBatch(bob, friend.uid);
      friends.push(friend.uid);
    }
    const stranger = await newUser('stranger');
    await assert.rejects(award(bob, 'sosyal', [...friends.slice(0, 4), stranger.uid]));
    await award(bob, 'sosyal', friends);
    await adminSet(`users/${bob.uid}`, { displayName: 'bob', accountType: 'couple', totalPoints: 100, visitCount: 10 });
    await award(bob, 'yuz-puan', []);
  });

  test('Ekip Ruhu: yalnızca katılınan plan, bekleyen davet sayılmaz', async () => {
    const owner = await newUser('owner');
    const ayse = await newUser('ayse');
    await followBatch(owner, ayse.uid);
    const ref = doc(collection(owner.db, 'planned_trips'));
    await setDoc(ref, {
      userId: owner.uid, title: 'Tur', date: '2026-12-20', locationIds: ['galata'], locationNames: ['Galata Kulesi'],
      note: '', invitedIds: [ayse.uid], memberIds: [], createdAt: serverTimestamp(),
    });
    await assert.rejects(award(ayse, 'ekip', [ref.id]), 'henüz katılmadı');
    await updateDoc(doc(ayse.db, 'planned_trips', ref.id), {
      invitedIds: arrayRemove(ayse.uid),
      memberIds: arrayUnion(ayse.uid),
    });
    await award(ayse, 'ekip', [ref.id]);
  });

  test('bonus puan: rozetle birlikte bir kez ve doğru miktarda', async () => {
    const bob = await newUser('bob');
    await checkInBatch(bob);
    const before = (await profileOf(bob)).totalPoints;
    await assert.rejects(award(bob, 'ilk-adim', [], { withBonus: false }), 'bonussuz rozet');
    await assert.rejects(award(bob, 'ilk-adim', [], { bonus: 100 }), 'fazla bonus');
    await assert.rejects(
      updateDoc(doc(bob.db, 'users', bob.uid), { totalPoints: increment(BADGE_BONUS), lastBadgeId: 'kasif' }),
      'rozetsiz bonus'
    );
    await award(bob, 'ilk-adim', []);
    assert.equal((await profileOf(bob)).totalPoints, before + BADGE_BONUS);
    await assert.rejects(
      updateDoc(doc(bob.db, 'users', bob.uid), { totalPoints: increment(BADGE_BONUS), lastBadgeId: 'ilk-adim' }),
      'aynı rozete ikinci bonus'
    );
  });

  test('Kahve Kaşifi: üç farklı kahve etiketli mekan', async () => {
    const bob = await newUser('bob');
    const kahve = [];
    for (let i = 0; i < 3; i++) {
      const id = `${bob.uid}-kahve${i}`;
      await rawSet(`locations/${id}`, {
        name: { stringValue: id }, description: { stringValue: 'x' },
        tags: { arrayValue: { values: [{ stringValue: 'kahve' }] } },
      });
      await rawSet(`users/${bob.uid}/visits/${id}`, {
        lastAwardedAt: { timestampValue: new Date().toISOString() }, checkInId: { stringValue: 'eski' },
      });
      kahve.push(id);
    }
    const park = await visitedPlace(bob, `${bob.uid}-park`, 'Park', 'Fatih');
    await assert.rejects(award(bob, 'kahve-kasifi', [kahve[0], kahve[1], park]), 'etiketsiz mekan');
    await assert.rejects(award(bob, 'kahve-kasifi', [kahve[0], kahve[1], kahve[1]]), 'tekrar');
    await award(bob, 'kahve-kasifi', kahve);
  });

  test('Gece Kuşu: İstanbul saatiyle 22.00–04.00 arası üç check-in', async () => {
    const bob = await newUser('bob');
    const alice = await newUser('alice');
    // UTC 20:30 = İstanbul 23:30; UTC 00:15 = 03:15; UTC 19:10 = 22:10; UTC 12:00 = 15:00.
    const n1 = await pastCheckIn(bob, `${bob.uid}-n1`, 'galata', Date.UTC(2026, 10, 10, 20, 30));
    const n2 = await pastCheckIn(bob, `${bob.uid}-n2`, 'galata', Date.UTC(2026, 10, 12, 0, 15));
    const n3 = await pastCheckIn(bob, `${bob.uid}-n3`, 'galata', Date.UTC(2026, 10, 13, 19, 10));
    const day = await pastCheckIn(bob, `${bob.uid}-d1`, 'galata', Date.UTC(2026, 10, 14, 12));
    const early = await pastCheckIn(bob, `${bob.uid}-d2`, 'galata', Date.UTC(2026, 10, 14, 1, 30)); // 04:30
    const other = await pastCheckIn(alice, `${alice.uid}-n`, 'galata', Date.UTC(2026, 10, 10, 21));
    await assert.rejects(award(bob, 'gece-kusu', [n1, n2, day]), 'gündüz');
    await assert.rejects(award(bob, 'gece-kusu', [n1, n2, early]), 'sabah 04.30');
    await assert.rejects(award(bob, 'gece-kusu', [n1, n2, other]), 'başkasının');
    await assert.rejects(award(bob, 'gece-kusu', [n1, n2, n2]), 'tekrar');
    await award(bob, 'gece-kusu', [n1, n2, n3]);
  });

  test('mekan etiketleri yalnızca bilinen değerler', async () => {
    const admin = await newUser('admin');
    await adminSet(`users/${admin.uid}`, {
      displayName: 'admin', accountType: 'friends', totalPoints: 0, visitCount: 0, role: 'admin',
    });
    const place = { name: 'Kahveci', description: 'x', isFree: false, isSponsored: false, sponsorInfo: null };
    await setDoc(doc(admin.db, 'locations', `etiket-${Date.now()}`), { ...place, tags: ['kahve'] });
    await assert.rejects(setDoc(doc(admin.db, 'locations', `etiket2-${Date.now()}`), { ...place, tags: ['bar'] }));
  });
});

describe('gezi sohbeti ve anketler', () => {
  /** Sahibi, kabul etmiş bir katılımcı, bekleyen bir davetli ve bir yabancı. */
  async function tripWithPeople() {
    const owner = await newUser('owner');
    const member = await newUser('member');
    const pending = await newUser('pending');
    const stranger = await newUser('stranger');
    await followBatch(owner, member.uid);
    await followBatch(owner, pending.uid);
    const ref = doc(collection(owner.db, 'planned_trips'));
    await setDoc(ref, {
      userId: owner.uid, title: 'Tur', date: '2026-12-20', locationIds: ['galata'], locationNames: ['Galata Kulesi'],
      note: '', invitedIds: [member.uid, pending.uid], memberIds: [], createdAt: serverTimestamp(),
    });
    await updateDoc(doc(member.db, 'planned_trips', ref.id), {
      invitedIds: arrayRemove(member.uid),
      memberIds: arrayUnion(member.uid),
    });
    return { owner, member, pending, stranger, tripId: ref.id };
  }

  const message = (user, name, text = 'Saat kaçta buluşuyoruz?') => ({
    userId: user.uid, userName: name, text, createdAt: serverTimestamp(),
  });
  const send = (user, tripId, data) => setDoc(doc(collection(user.db, 'planned_trips', tripId, 'messages')), data);

  test('sahibi ve katılan yazar ve okur; bekleyen davetli ve yabancı okuyamaz, yazamaz', async () => {
    const { owner, member, pending, stranger, tripId } = await tripWithPeople();
    await send(owner, tripId, message(owner, 'owner'));
    await send(member, tripId, message(member, 'member'));
    const list = await getDocs(query(collection(member.db, 'planned_trips', tripId, 'messages'), orderBy('createdAt')));
    assert.equal(list.size, 2);
    await assert.rejects(getDocs(collection(pending.db, 'planned_trips', tripId, 'messages')), 'bekleyen okuyamaz');
    await assert.rejects(getDocs(collection(stranger.db, 'planned_trips', tripId, 'messages')), 'yabancı okuyamaz');
    await assert.rejects(send(pending, tripId, message(pending, 'pending')), 'bekleyen yazamaz');
    await assert.rejects(send(stranger, tripId, message(stranger, 'stranger')), 'yabancı yazamaz');
  });

  test('başkası adına, boş veya uzun mesaj reddedilir; mesajı yalnızca yazan siler', async () => {
    const { owner, member, tripId } = await tripWithPeople();
    await assert.rejects(send(member, tripId, message(member, 'owner')), 'sahte ad');
    await assert.rejects(send(member, tripId, { ...message(member, 'member'), userId: owner.uid }), 'başkası adına');
    await assert.rejects(send(member, tripId, message(member, 'member', '  ')), 'boş');
    await assert.rejects(send(member, tripId, message(member, 'member', 'x'.repeat(501))), 'uzun');
    const ref = doc(collection(member.db, 'planned_trips', tripId, 'messages'));
    await setDoc(ref, message(member, 'member'));
    await assert.rejects(writeBatch(owner.db).delete(doc(owner.db, ref.path)).commit(), 'sahibi bile silemez');
    await writeBatch(member.db).delete(ref).commit();
  });

  test('plandan ayrılan sohbeti artık okuyamaz', async () => {
    const { member, tripId } = await tripWithPeople();
    await updateDoc(doc(member.db, 'planned_trips', tripId), { memberIds: arrayRemove(member.uid) });
    await assert.rejects(getDocs(collection(member.db, 'planned_trips', tripId, 'messages')));
  });

  const pollData = (user, options = ['Cumartesi', 'Pazar']) => ({
    question: 'Hangi gün gidelim?', options, counts: options.map(() => 0), createdBy: user.uid,
    createdAt: serverTimestamp(),
  });

  async function createPoll(user, tripId, options) {
    const ref = doc(collection(user.db, 'planned_trips', tripId, 'polls'));
    await setDoc(ref, pollData(user, options));
    return ref.id;
  }

  /** apps/mobile/src/services/polls.ts vote/unvote ile aynı batch. */
  function vote(user, tripId, pollId, option, size = 2, { remove = false, counts } = {}) {
    const batch = writeBatch(user.db);
    const pollRef = doc(user.db, 'planned_trips', tripId, 'polls', pollId);
    const voteRef = doc(user.db, 'planned_trips', tripId, 'polls', pollId, 'votes', user.uid);
    if (remove) batch.delete(voteRef);
    else batch.set(voteRef, { option, createdAt: serverTimestamp() });
    batch.update(pollRef, { counts: counts ?? Array.from({ length: size }, (_, i) => increment(0)) });
    return { batch, pollRef };
  }

  async function castVote(user, tripId, pollId, option, before, { remove = false } = {}) {
    const after = before.map((c, i) => c + (i === option ? (remove ? -1 : 1) : 0));
    const { batch } = vote(user, tripId, pollId, option, before.length, { remove, counts: after });
    await batch.commit();
    return after;
  }

  test('katılımcılar anket açar; geçersiz anket reddedilir; yabancı açamaz', async () => {
    const { owner, member, stranger, tripId } = await tripWithPeople();
    await createPoll(member, tripId);
    await createPoll(owner, tripId, ['A', 'B', 'C', 'D']);
    await assert.rejects(createPoll(stranger, tripId), 'yabancı');
    await assert.rejects(createPoll(owner, tripId, ['Tek']), 'tek şık');
    await assert.rejects(createPoll(owner, tripId, ['A', 'B', 'C', 'D', 'E']), '5 şık');
    await assert.rejects(createPoll(owner, tripId, ['A', 'A']), 'tekrar');
    const ref = doc(collection(owner.db, 'planned_trips', tripId, 'polls'));
    await assert.rejects(setDoc(ref, { ...pollData(owner), counts: [5, 0] }), 'hazır oy');
  });

  test('oy ver, geri al, yeniden ver: sayaç tutarlı kalır', async () => {
    const { owner, member, tripId } = await tripWithPeople();
    const pollId = await createPoll(owner, tripId);
    let counts = await castVote(member, tripId, pollId, 1, [0, 0]);
    counts = await castVote(owner, tripId, pollId, 1, counts);
    assert.deepEqual((await getDoc(doc(owner.db, 'planned_trips', tripId, 'polls', pollId))).data().counts, [0, 2]);
    counts = await castVote(member, tripId, pollId, 1, counts, { remove: true });
    counts = await castVote(member, tripId, pollId, 0, counts);
    assert.deepEqual((await getDoc(doc(owner.db, 'planned_trips', tripId, 'polls', pollId))).data().counts, [1, 1]);
  });

  test('iki kez oy, yanlış şıkka sayaç, oysuz sayaç ve yabancı oy reddedilir', async () => {
    const { owner, member, pending, tripId } = await tripWithPeople();
    const pollId = await createPoll(owner, tripId);
    const counts = await castVote(member, tripId, pollId, 0, [0, 0]);
    await assert.rejects(castVote(member, tripId, pollId, 0, counts), 'ikinci oy');
    await assert.rejects(
      vote(owner, tripId, pollId, 0, 2, { counts: [counts[0], counts[1] + 1] }).batch.commit(),
      'oy 0, sayaç 1'
    );
    await assert.rejects(
      updateDoc(doc(owner.db, 'planned_trips', tripId, 'polls', pollId), { counts: [counts[0] + 1, counts[1]] }),
      'oy kaydı yok'
    );
    await assert.rejects(
      vote(owner, tripId, pollId, 1, 2, { counts: [counts[0], counts[1] + 2] }).batch.commit(),
      'iki birden'
    );
    await assert.rejects(castVote(pending, tripId, pollId, 1, counts), 'bekleyen davetli');
    await assert.rejects(castVote(owner, tripId, pollId, 5, counts), 'olmayan şık');
  });

  test('anketi açan ya da plan sahibi siler, diğer katılımcı silemez', async () => {
    const { owner, member, tripId } = await tripWithPeople();
    const byOwner = await createPoll(owner, tripId);
    const byMember = await createPoll(member, tripId);
    await assert.rejects(
      writeBatch(member.db).delete(doc(member.db, 'planned_trips', tripId, 'polls', byOwner)).commit()
    );
    await writeBatch(owner.db).delete(doc(owner.db, 'planned_trips', tripId, 'polls', byMember)).commit();
  });
});

describe('hesap silme', () => {
  /** apps/mobile/src/services/comments.ts addComment ile aynı batch. */
  async function comment(user, name, checkInId, text = 'güzel') {
    const ref = doc(collection(user.db, 'check_ins', checkInId, 'comments'));
    const batch = writeBatch(user.db);
    batch.set(ref, { userId: user.uid, userName: name, text, createdAt: serverTimestamp() });
    batch.update(doc(user.db, 'check_ins', checkInId), { commentCount: increment(1), lastCommentId: ref.id });
    await batch.commit();
    return ref.id;
  }

  async function like(user, checkInId) {
    const batch = writeBatch(user.db);
    batch.set(doc(user.db, 'check_ins', checkInId, 'likes', user.uid), { createdAt: serverTimestamp() });
    batch.update(doc(user.db, 'check_ins', checkInId), { likeCount: increment(1) });
    await batch.commit();
  }

  async function lastCheckIn(user) {
    return (await profileOf(user)).lastCheckInId;
  }

  test('işaret yokken profil, rozet/ziyaret ve puanlı check-in toptan silinemez', async () => {
    const alice = await newUser('Alice');
    await checkInBatch(alice);
    const checkInId = await lastCheckIn(alice);
    await assert.rejects(writeBatch(alice.db).delete(doc(alice.db, 'users', alice.uid)).commit(), 'profil');
    await assert.rejects(
      writeBatch(alice.db).delete(doc(alice.db, 'users', alice.uid, 'visits', 'galata')).commit(),
      'ziyaret'
    );
    await assert.rejects(writeBatch(alice.db).delete(doc(alice.db, 'check_ins', checkInId)).commit(), 'check-in');
  });

  test('işareti yalnızca sahibi ve yalnızca true olarak koyar', async () => {
    const alice = await newUser('Alice');
    const bob = await newUser('Bob');
    await assert.rejects(updateDoc(doc(bob.db, 'users', alice.uid), { deleting: true }), 'başkası');
    await assert.rejects(updateDoc(doc(alice.db, 'users', alice.uid), { deleting: false }), 'false');
    await assert.rejects(
      updateDoc(doc(alice.db, 'users', alice.uid), { deleting: true, totalPoints: 500 }),
      'puanla birlikte'
    );
    await updateDoc(doc(alice.db, 'users', alice.uid), { deleting: true });
  });

  test('silinen kişinin işareti başkasına silme yetkisi vermez', async () => {
    const alice = await newUser('Alice');
    const bob = await newUser('Bob');
    await checkInBatch(alice);
    const checkInId = await lastCheckIn(alice);
    await updateDoc(doc(alice.db, 'users', alice.uid), { deleting: true });
    await assert.rejects(writeBatch(bob.db).delete(doc(bob.db, 'check_ins', checkInId)).commit(), 'check-in');
    await assert.rejects(writeBatch(bob.db).delete(doc(bob.db, 'users', alice.uid)).commit(), 'profil');
    await assert.rejects(
      writeBatch(bob.db).delete(doc(bob.db, 'users', alice.uid, 'badges', 'ilk-adim')).commit(),
      'rozet'
    );
  });

  test('servisteki sırayla tüm veriler silinir; diğer kişinin sayaçları tutarlı kalır', async () => {
    const alice = await newUser('Alice');
    const bob = await newUser('Bob');
    await checkInBatch(alice);
    const aliceCheckIn = await lastCheckIn(alice);
    await checkInBatch(bob);
    const bobCheckIn = await lastCheckIn(bob);
    await followBatch(alice, bob.uid);
    await followBatch(bob, alice.uid);
    await comment(bob, 'Bob', aliceCheckIn);
    await like(bob, aliceCheckIn);
    await comment(alice, 'Alice', bobCheckIn);
    await comment(bob, 'Bob', bobCheckIn);

    // apps/mobile/src/services/account.ts deleteAccount ile aynı adımlar.
    await updateDoc(doc(alice.db, 'users', alice.uid), { deleting: true });

    const own = await getDocs(query(collection(alice.db, 'check_ins'), where('userId', '==', alice.uid)));
    for (const c of own.docs) {
      const batch = writeBatch(alice.db);
      for (const sub of ['likes', 'comments']) {
        (await getDocs(collection(alice.db, 'check_ins', c.id, sub))).docs.forEach((d) => batch.delete(d.ref));
      }
      await batch.commit();
    }
    const ownBatch = writeBatch(alice.db);
    own.docs.forEach((d) => ownBatch.delete(d.ref));
    await ownBatch.commit();

    const mine = await getDocs(query(collectionGroup(alice.db, 'comments'), where('userId', '==', alice.uid)));
    assert.equal(mine.size, 1);
    for (const c of mine.docs) {
      const batch = writeBatch(alice.db);
      batch.delete(c.ref);
      batch.update(c.ref.parent.parent, { commentCount: increment(-1), lastCommentId: c.id });
      await batch.commit();
    }

    const follows = writeBatch(alice.db);
    follows.delete(doc(alice.db, 'users', alice.uid, 'following', bob.uid));
    follows.delete(doc(alice.db, 'users', bob.uid, 'followers', alice.uid));
    follows.delete(doc(alice.db, 'users', bob.uid, 'notifications', `follow_${alice.uid}`));
    follows.delete(doc(alice.db, 'users', alice.uid, 'followers', bob.uid));
    follows.delete(doc(alice.db, 'users', bob.uid, 'following', alice.uid));
    await follows.commit();

    const rest = writeBatch(alice.db);
    for (const sub of ['notifications', 'notification_state', 'blocked', 'badges', 'visits']) {
      (await getDocs(collection(alice.db, 'users', alice.uid, sub))).docs.forEach((d) => rest.delete(d.ref));
    }
    await rest.commit();
    await writeBatch(alice.db).delete(doc(alice.db, 'users', alice.uid)).commit();

    assert.equal((await getDoc(doc(bob.db, 'users', alice.uid))).exists(), false);
    assert.equal((await getDoc(doc(bob.db, 'check_ins', aliceCheckIn))).exists(), false);
    const bobPost = (await getDoc(doc(bob.db, 'check_ins', bobCheckIn))).data();
    assert.equal(bobPost.commentCount, 1, 'yalnızca Bob\'un yorumu kaldı');
    assert.equal((await getDocs(collection(bob.db, 'users', bob.uid, 'followers'))).size, 0);
    assert.equal((await getDocs(collection(bob.db, 'users', bob.uid, 'following'))).size, 0);
  });
});

// ---------------------------------------------------------------- Sponsorluk akışı (uçtan uca)

describe('sponsorluk akışı (uçtan uca)', () => {
  async function newAdmin() {
    const admin = await newUser('admin');
    await adminSet(`users/${admin.uid}`, {
      displayName: 'admin', accountType: 'friends', totalPoints: 0, visitCount: 0, role: 'admin',
    });
    return admin;
  }

  test('admin mekanı sponsorlu yapar, duyuru yayınlar; kullanıcı görür, check-in yapar; istatistik ve kapanış', async () => {
    const admin = await newAdmin();
    const ayse = await newUser('Ayse');
    const can = await newUser('Can');
    const id = `sponsor-${Date.now()}`;
    const name = 'Kuzguncuk Kahvecisi';

    // 1) apps/web/src/lib/locations.ts: admin mekanı ekler, sonra sponsor bilgisiyle sponsorlu yapar.
    await setDoc(doc(admin.db, 'locations', id), {
      name, description: 'Boğaz manzaralı kahve.', district: 'Üsküdar', category: 'Kafe',
      coordinates: { latitude: 41.037, longitude: 29.031 }, rating: 4.5,
      isFree: false, isSponsored: false, sponsorInfo: null,
    });
    await assert.rejects(
      updateDoc(doc(ayse.db, 'locations', id), { isSponsored: true }),
      'kullanıcı mekanı sponsorlu yapamaz'
    );
    await updateDoc(doc(admin.db, 'locations', id), {
      isSponsored: true,
      sponsorInfo: { name, offer: 'Check-in yapana ikinci kahve bizden' },
    });

    // 2) apps/web/src/lib/announcements.ts createAnnouncement ile aynı veri.
    const announcement = {
      title: 'Hafta sonu kampanyası', body: 'Check-in yapana ikinci kahve bizden.',
      locationId: id, locationName: name, createdAt: serverTimestamp(),
    };
    await assert.rejects(
      setDoc(doc(collection(admin.db, 'announcements')), { ...announcement, locationName: 'Başka Ad' }),
      'mekan adı tutmalı'
    );
    const annRef = doc(collection(admin.db, 'announcements'));
    await setDoc(annRef, announcement);

    // 3) Mobil: kullanıcı duyuruyu ve sponsor bilgisini okur, duyuruları görüldü işaretler.
    const feed = await getDocs(query(collection(ayse.db, 'announcements'), orderBy('createdAt', 'desc')));
    assert.ok(feed.docs.some((d) => d.id === annRef.id));
    const location = (await getDoc(doc(ayse.db, 'locations', id))).data();
    assert.equal(location.isSponsored, true);
    assert.equal(location.sponsorInfo.offer, 'Check-in yapana ikinci kahve bizden');
    await setDoc(doc(ayse.db, 'users', ayse.uid, 'notification_state', 'announcements'), {
      lastSeenAt: serverTimestamp(),
    });
    await assert.rejects(deleteDoc(doc(ayse.db, 'announcements', annRef.id)), 'kullanıcı duyuruyu silemez');

    // 4) İki kullanıcı sponsorlu mekanda puanlı check-in yapar.
    await checkInBatch(ayse, { locationId: id, locationName: name });
    await checkInBatch(can, { locationId: id, locationName: name });
    assert.equal((await profileOf(ayse)).totalPoints, POINTS);

    // 5) apps/web/src/lib/sponsor-stats.ts: admin mekanın check-in'lerini sayar.
    const stats = await getDocs(query(collection(admin.db, 'check_ins'), where('locationId', '==', id)));
    assert.equal(stats.size, 2);
    assert.equal(new Set(stats.docs.map((d) => d.data().userId)).size, 2);

    // 6) Sponsorluk biter: duyuru kaldırılır, yeni duyuru yazılamaz.
    await deleteDoc(doc(admin.db, 'announcements', annRef.id));
    await updateDoc(doc(admin.db, 'locations', id), { isSponsored: false, sponsorInfo: null });
    await assert.rejects(
      setDoc(doc(collection(admin.db, 'announcements')), announcement),
      'sponsorluğu biten mekana duyuru yazılamaz'
    );
    assert.equal((await getDoc(doc(ayse.db, 'announcements', annRef.id))).exists(), false);
  });
});

// ---------------------------------------------------------------- Sprint 9: Yakın Arkadaşlar ve gizlilik modu

describe('yakın arkadaşlar ve gizlilik modu', () => {
  const closeRef = (user, ownerUid, friendUid) => doc(user.db, 'users', ownerUid, 'close_friends', friendUid);
  const addClose = (user, friendUid) => setDoc(closeRef(user, user.uid, friendUid), { createdAt: serverTimestamp() });
  const feedRef = (user, friendUid, checkInId) => doc(user.db, 'users', friendUid, 'close_feed', checkInId);
  /** apps/mobile/src/services/close-friends.ts shareWithCloseFriends ile aynı kayıt. */
  const deliver = (user, friendUid, checkInId) =>
    setDoc(feedRef(user, friendUid, checkInId), { ownerId: user.uid, createdAt: serverTimestamp() });

  async function trio() {
    const alice = await newUser('Alice');
    const bob = await newUser('Bob');
    const eve = await newUser('Eve');
    await followBatch(alice, bob.uid);
    await addClose(alice, bob.uid);
    return { alice, bob, eve };
  }

  async function closeCheckIn(user) {
    await checkInBatch(user, { points: 0, visibility: 'close' });
    return (await profileOf(user)).lastCheckInId;
  }

  const byOwner = (user, ownerUid, visibility) =>
    query(
      collection(user.db, 'check_ins'),
      where('userId', '==', ownerUid),
      ...(visibility ? [where('visibility', '==', visibility)] : [])
    );

  test('listeye yalnızca takip edilen eklenir; listeyi yalnızca sahibi görür', async () => {
    const { alice, bob, eve } = await trio();
    await assert.rejects(addClose(alice, eve.uid), 'takip etmediği kişi');
    await assert.rejects(addClose(alice, alice.uid), 'kendisi');
    await assert.rejects(setDoc(closeRef(eve, alice.uid, eve.uid), { createdAt: serverTimestamp() }), 'başkasının listesi');
    await assert.rejects(getDoc(closeRef(bob, alice.uid, bob.uid)), 'listedeki kişi listeyi göremez');
    assert.equal((await getDocs(collection(alice.db, 'users', alice.uid, 'close_friends'))).size, 1);
    await deleteDoc(closeRef(alice, alice.uid, bob.uid));
  });

  test('gizli check-in: sahibi ve listedekiler tek tek okur; sorgularda yalnızca sahibine görünür', async () => {
    const { alice, bob, eve } = await trio();
    const id = await closeCheckIn(alice);
    await getDoc(doc(alice.db, 'check_ins', id));
    await getDoc(doc(bob.db, 'check_ins', id));
    await assert.rejects(getDoc(doc(eve.db, 'check_ins', id)), 'listede olmayan');

    for (const user of [bob, eve]) {
      await assert.rejects(getDocs(byOwner(user, alice.uid)), 'filtresiz sorgu');
      await assert.rejects(getDocs(query(collection(user.db, 'check_ins'))), 'tamamen filtresiz sorgu');
      await assert.rejects(getDocs(byOwner(user, alice.uid, 'close')), 'gizlileri sorgulama');
      const publicOnly = await getDocs(byOwner(user, alice.uid, 'public'));
      assert.ok(publicOnly.docs.every((d) => d.id !== id));
    }
    const own = await getDocs(byOwner(alice, alice.uid));
    assert.ok(own.docs.some((d) => d.id === id));

    // Listeden çıkarılan kişi eski gizli paylaşımları da göremez.
    await deleteDoc(closeRef(alice, alice.uid, bob.uid));
    await assert.rejects(getDoc(doc(bob.db, 'check_ins', id)));
  });

  test('gizli check-in kutusu: yalnızca sahibi, yalnızca listedekilere ve yalnızca gizli paylaşım için', async () => {
    const { alice, bob, eve } = await trio();
    const id = await closeCheckIn(alice);
    await assert.rejects(deliver(alice, eve.uid, id), 'listede olmayan');
    await assert.rejects(deliver(eve, bob.uid, id), 'sahibi olmayan');
    await checkInBatch(alice, { points: 0 });
    await assert.rejects(deliver(alice, bob.uid, (await profileOf(alice)).lastCheckInId), 'açık paylaşım');
    await deliver(alice, bob.uid, id);
    const box = await getDocs(query(collection(bob.db, 'users', bob.uid, 'close_feed'), orderBy('createdAt', 'desc')));
    assert.deepEqual(box.docs.map((d) => [d.id, d.data().ownerId]), [[id, alice.uid]]);
    await assert.rejects(getDocs(collection(eve.db, 'users', bob.uid, 'close_feed')), 'başkasının kutusu');
    await deleteDoc(feedRef(bob, bob.uid, id));
  });

  test('görünürlük alanı zorunlu ve yalnızca public/close', async () => {
    const { alice } = await trio();
    await assert.rejects(checkInBatch(alice, { points: 0, visibility: undefined }), 'görünürlük yok');
    await assert.rejects(checkInBatch(alice, { points: 0, visibility: 'arkadas' }), 'bilinmeyen değer');
    await assert.rejects(checkInBatch(alice, { points: 0, visibility: 'close', audience: ['x'] }), 'fazla alan');
  });

  test('gizli check-in: listede olmayan beğenemez, yorumları okuyamaz', async () => {
    const { alice, bob, eve } = await trio();
    const id = await closeCheckIn(alice);
    const like = (user) => {
      const batch = writeBatch(user.db);
      batch.set(doc(user.db, 'check_ins', id, 'likes', user.uid), { createdAt: serverTimestamp() });
      batch.update(doc(user.db, 'check_ins', id), { likeCount: increment(1) });
      return batch.commit();
    };
    await assert.rejects(like(eve), 'beğeni');
    await like(bob);
    await assert.rejects(getDocs(collection(eve.db, 'check_ins', id, 'likes')), 'beğenileri okuma');
    await assert.rejects(getDocs(collection(eve.db, 'check_ins', id, 'comments')), 'yorumları okuma');
    await assert.rejects(
      getDocs(query(collectionGroup(eve.db, 'comments'), where('userId', '==', bob.uid))),
      'başkasının yorumları (koleksiyon grubu)'
    );
    await getDocs(query(collectionGroup(eve.db, 'comments'), where('userId', '==', eve.uid)));
  });

  test('eski check-in: sahibi visibility: public ekler, başkası ekleyemez, gizliye çevrilemez', async () => {
    const { alice, eve } = await trio();
    const id = `eski-${Date.now()}`;
    await adminSet(`check_ins/${id}`, {
      userId: alice.uid, locationId: 'galata', locationName: 'Galata Kulesi', note: '', points: 0,
    });
    await getDoc(doc(eve.db, 'check_ins', id)); // alanı olmayan kayıt tek tek herkese açık
    await assert.rejects(getDocs(byOwner(eve, alice.uid)), 'ama filtresiz sorguyla listelenmez');
    await assert.rejects(updateDoc(doc(eve.db, 'check_ins', id), { visibility: 'public' }), 'başkası');
    await assert.rejects(updateDoc(doc(alice.db, 'check_ins', id), { visibility: 'close' }), 'gizliye');
    await updateDoc(doc(alice.db, 'check_ins', id), { visibility: 'public' });
    await assert.rejects(updateDoc(doc(alice.db, 'check_ins', id), { visibility: 'public' }), 'ikinci kez');
  });

  test('yakın arkadaş bildirimi: yalnızca listedekilere, check-in sahibi tarafından', async () => {
    const { alice, bob, eve } = await trio();
    await checkInBatch(alice, { points: 0 });
    const id = (await profileOf(alice)).lastCheckInId;
    const notice = (overrides = {}) => ({
      type: 'close_checkin', actorId: alice.uid, actorName: 'Alice', targetId: id,
      targetName: 'Galata Kulesi', read: false, createdAt: serverTimestamp(), ...overrides,
    });
    const inbox = (user, ownerUid) => doc(user.db, 'users', ownerUid, 'notifications', `close_${id}`);
    await assert.rejects(setDoc(inbox(alice, eve.uid), notice()), 'listede olmayan');
    await assert.rejects(setDoc(inbox(alice, bob.uid), notice({ targetName: 'Başka Yer' })), 'yanlış mekan');
    await assert.rejects(
      setDoc(inbox(eve, bob.uid), notice({ actorId: eve.uid, actorName: 'Eve' })),
      'check-in sahibi olmayan'
    );
    await setDoc(inbox(alice, bob.uid), notice());
    assert.equal((await getDoc(inbox(bob, bob.uid))).data().type, 'close_checkin');
  });
});

describe('sorgu kuralları: varsayılan değerli alanlar', () => {
  test('gezi planları filtresiz sorguyla listelenemez', async () => {
    const alice = await newUser('Alice');
    const eve = await newUser('Eve');
    await setDoc(doc(alice.db, 'planned_trips', `gizli-${Date.now()}`), {
      userId: alice.uid, title: 'Gizli gezi', date: '2026-12-31', locationIds: ['galata'],
      locationNames: ['Galata Kulesi'], note: '', createdAt: serverTimestamp(),
    });
    const result = await getDocs(query(collection(eve.db, 'planned_trips'))).then(
      (r) => r.docs.map((d) => d.data().userId),
      (e) => e.code
    );
    assert.equal(result, 'permission-denied', `sızan planlar: ${JSON.stringify(result)}`);
  });
});

describe('sesli not', () => {
  const cloud = () =>
    readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').match(
      /function cloudinaryCloudName\(\) \{\s*return '([^']+)'/
    )[1];

  test('Cloudinary ses adresi ve 1–60 saniye; ikisi birlikte yazılır', async () => {
    const bob = await newUser('bob');
    const url = `https://res.cloudinary.com/${cloud()}/video/upload/v1/not.m4a`;
    await checkInBatch(bob, { points: 0, voiceNoteUrl: url, voiceNoteSeconds: 12 });
    await assert.rejects(checkInBatch(bob, { points: 0, voiceNoteUrl: url }), 'süresiz');
    await assert.rejects(checkInBatch(bob, { points: 0, voiceNoteSeconds: 5 }), 'adressiz');
    await assert.rejects(checkInBatch(bob, { points: 0, voiceNoteUrl: url, voiceNoteSeconds: 61 }), 'çok uzun');
    await assert.rejects(checkInBatch(bob, { points: 0, voiceNoteUrl: url, voiceNoteSeconds: 0 }), 'sıfır');
    await assert.rejects(
      checkInBatch(bob, { points: 0, voiceNoteUrl: 'https://kotu-site.com/not.m4a', voiceNoteSeconds: 5 }),
      'başka site'
    );
    await assert.rejects(
      checkInBatch(bob, {
        points: 0,
        voiceNoteUrl: `https://res.cloudinary.com/${cloud()}/image/upload/v1/not.jpg`,
        voiceNoteSeconds: 5,
      }),
      'görsel adresi'
    );
  });
});
