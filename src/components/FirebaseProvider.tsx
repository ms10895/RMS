import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  checkSeedStatus,
  loadPersistedSnapshotFromFirestore,
} from '../lib/seedDatabase';
import { useRmsStore } from '../store/useRmsStore';
import type { MenuItem, RestaurantTable } from '../types/rms';

interface FirebaseContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  dbSeeded: boolean;
  refreshSeedStatus: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  authReady: false,
  firebaseUser: null,
  dbSeeded: false,
  refreshSeedStatus: async () => {},
  signInWithGoogle: async () => {},
  signOutUser: async () => {},
});

export function useFirebase() {
  return useContext(FirebaseContext);
}

export const FirebaseProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [dbSeeded, setDbSeeded] = useState(false);

  const hydrateFromDatabase = useRmsStore((s) => s.hydrateFromDatabase);
  const pushToast = useRmsStore((s) => s.pushToast);

  const syncIfSeeded = async () => {
    if (!auth.currentUser) {
      setDbSeeded(false);
      return;
    }
    try {
      const seeded = await checkSeedStatus();
      setDbSeeded(seeded);
      if (seeded) {
        const snap = await loadPersistedSnapshotFromFirestore();
        if (snap && (snap.tables.length > 0 || snap.menuItems.length > 0)) {
          hydrateFromDatabase(
            snap.tables as Partial<RestaurantTable>[],
            snap.menuItems as Partial<MenuItem>[]
          );
        }
      }
    } catch {
      // Non-staff signed-in users or unseeded instances gracefully retain Phase 1 demo defaults
      setDbSeeded(false);
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        await syncIfSeeded();
      } else {
        setDbSeeded(false);
      }
    });
    return unsubscribe;
  }, []);

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      pushToast({
        title: 'Signed In',
        description: 'Connected with Google account.',
        variant: 'success',
      });
    } catch (error) {
      pushToast({
        title: 'Sign-In Cancelled',
        description:
          error instanceof Error ? error.message : 'Unable to complete Google sign-in.',
        variant: 'error',
      });
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
    setDbSeeded(false);
    pushToast({
      title: 'Signed Out',
      description: 'Session ended.',
      variant: 'info',
    });
  };

  return (
    <FirebaseContext.Provider
      value={{
        authReady,
        firebaseUser,
        dbSeeded,
        refreshSeedStatus: syncIfSeeded,
        signInWithGoogle,
        signOutUser,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
};
