import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { COLLECTIONS, type UserProfile } from '@repo/shared';

import { auth, db } from '@/firebase';
import { isAccountDeletionInProgress } from '@/services/account';
import { migrateLegacyVisibilityOnce } from '@/services/checkins';
import {
  createUserProfile,
  fallbackDisplayName,
  migrateLegacyProfile,
  syncSearchName,
} from '@/services/users';

/**
 * Kayıtta profil, hesap açıldıktan hemen sonra yazılır. Bu süre içinde gelmezse (ör. ağ
 * kesildi) profil burada onarılır; yoksa kullanıcı profilsiz hesapla içeride takılı kalırdı.
 */
const PROFILE_RECOVERY_MS = 5000;

type AuthState = {
  user: User | null;
  /** Firestore'daki users/{uid} dokümanı; kayıt sırasında kısa bir süre null olabilir. */
  profile: UserProfile | null;
  initializing: boolean;
};

const AuthContext = createContext<AuthState>({
  user: null,
  profile: null,
  initializing: true,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  // Profil, ait olduğu kullanıcının uid'siyle birlikte tutulur; çıkış yapıldığında
  // veya kullanıcı değiştiğinde eski profil effect içinde sıfırlanmadan geçersiz sayılır.
  const [profileState, setProfileState] = useState<{ uid: string; data: UserProfile | null }>();
  const profile = user && profileState?.uid === user.uid ? profileState.data : null;
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setInitializing(false);
    });
  }, []);

  useEffect(() => {
    if (!user) return;

    let migrating = false;
    let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
    const currentUser = user;
    // Arama alanı bu oturumda yalnızca bir kez denenir. Reddedilen bir yazma dinleyiciyi
    // yeniden tetiklediği için her bildirimde denemek sonsuz döngüye yol açıyordu.
    let searchNameSynced = false;
    const unsubscribe = onSnapshot(
      doc(db, COLLECTIONS.users, user.uid),
      (snapshot) => {
        if (!snapshot.exists()) {
          setProfileState({ uid: user.uid, data: null });
          if (!recoveryTimer && !isAccountDeletionInProgress()) {
            recoveryTimer = setTimeout(() => {
              if (isAccountDeletionInProgress()) return;
              createUserProfile(currentUser.uid, {
                displayName: fallbackDisplayName(currentUser.email),
                accountType: 'friends',
              }).catch((error) => console.log('Eksik profil oluşturulamadı:', error.message));
            }, PROFILE_RECOVERY_MS);
          }
          return;
        }
        clearTimeout(recoveryTimer);
        recoveryTimer = undefined;
        const data = snapshot.data();
        if (data.totalPoints === undefined) {
          if (!migrating) {
            migrating = true;
            migrateLegacyProfile(user.uid, user.email, data).catch((error) => {
              console.log('Profil taşınamadı:', error.message);
              // Bir sonraki profil değişikliğinde yeniden denenebilsin.
              migrating = false;
            });
          }
          return;
        }
        setProfileState({ uid: user.uid, data: data as UserProfile });
        // Arama alanı olmayan (eski) hesaplar ilk girişte aramaya eklenir.
        if (!searchNameSynced) {
          searchNameSynced = true;
          syncSearchName(user.uid, data as UserProfile)?.catch((error) => {
            console.log('Arama alanı güncellenemedi:', error.message);
          });
          // Gizlilik modundan önceki check-in'ler herkese açık olarak işaretlenir (bir kez).
          migrateLegacyVisibilityOnce(user.uid).catch((error) => {
            console.log("Eski check-in'ler taşınamadı:", error.message);
          });
        }
      },
      (error) => {
        console.log('Profil dinlenemedi:', error.message);
      }
    );
    return () => {
      clearTimeout(recoveryTimer);
      unsubscribe();
    };
  }, [user]);

  return (
    <AuthContext.Provider value={{ user, profile, initializing }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
