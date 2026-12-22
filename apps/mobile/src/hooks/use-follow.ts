import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { doc, onSnapshot } from 'firebase/firestore';
import { COLLECTIONS } from '@repo/shared';

import { useAuth } from '@/context/auth';
import { db } from '@/firebase';
import { followUser, unfollowUser } from '@/services/follows';

/** Giriş yapmış kullanıcının targetId'yi takip edip etmediğini canlı izler. */
export function useFollow(targetId: string | undefined) {
  const { user, profile } = useAuth();
  const me = user?.uid;
  // Durum hangi çifte aitse onunla tutulur; ilk okuma gelene kadar düğme kilitli kalır.
  // Aksi hâlde zaten takip edilen birine "Takip Et" basılabiliyor ve kural sessizce reddediyordu.
  const key = me && targetId ? `${me}|${targetId}` : '';
  const [state, setState] = useState<{ key: string; following: boolean } | null>(null);
  const ready = state?.key === key;
  const isFollowing = ready && state.following;
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!me || !targetId || me === targetId) return;
    // Yalnızca sunucuya ulaşmış durumu yansıt; böylece isFollowing değiştiğinde
    // yapılan count() sorguları güncel sayıyı görür.
    return onSnapshot(
      doc(db, COLLECTIONS.users, me, 'following', targetId),
      { includeMetadataChanges: true },
      (snap) => {
        if (!snap.metadata.hasPendingWrites) setState({ key: `${me}|${targetId}`, following: snap.exists() });
      },
      (error) => console.log('Takip durumu okunamadı:', error.message)
    );
  }, [me, targetId]);

  function toggle() {
    if (!me || !targetId || !profile || busy || !ready) return;
    setBusy(true);
    const action = isFollowing
      ? unfollowUser(me, targetId)
      : followUser(me, targetId, profile.displayName);
    action
      .catch((error) => {
        console.log('Takip işlemi başarısız:', error.code, error.message);
        Alert.alert(
          isFollowing ? 'Takipten çıkılamadı' : 'Takip edilemedi',
          error.code === 'permission-denied'
            ? 'Bu kişiyi şu an takip edemezsin (engellenmiş olabilirsin).'
            : 'Bağlantını kontrol edip tekrar dene.'
        );
      })
      .finally(() => {
        setBusy(false);
      });
  }

  return { isFollowing, busy: busy || (!!key && me !== targetId && !ready), toggle, isSelf: !!me && me === targetId };
}
