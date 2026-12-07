import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

import { firebaseConfig } from '@/firebase-config';

// Web'de getReactNativePersistence yok; getAuth oturumu tarayıcıda (IndexedDB) saklar.
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
// Doğrulama ve şifre sıfırlama e-postaları Türkçe gelsin.
auth.languageCode = 'tr';
export const db = getFirestore(app);
