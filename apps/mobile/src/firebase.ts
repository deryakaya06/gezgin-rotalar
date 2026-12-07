import { initializeApp } from 'firebase/app';
import { initializeAuth, getReactNativePersistence } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { firebaseConfig } from '@/firebase-config';

const app = initializeApp(firebaseConfig);

export const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage),
});
// Doğrulama ve şifre sıfırlama e-postaları Türkçe gelsin.
auth.languageCode = 'tr';
export const db = getFirestore(app);