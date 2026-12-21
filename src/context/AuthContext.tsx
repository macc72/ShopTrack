import {
  onAuthStateChanged,
  signInWithRedirect,
  signOut as firebaseSignOut
} from 'firebase/auth';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, setAuthToken, setTokenProvider } from '../lib/apiClient';
import { auth, googleAuthProvider } from '../lib/firebase';
import { offlineDb } from '../lib/offlineDb';
import { AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  error: string | null;
  isOfflineSession: boolean;
  signInWithGoogle: () => Promise<void>;
  signInAsSeller: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOfflineSession, setIsOfflineSession] = useState(false);

  const cacheUserProfile = useCallback(async (profile: AuthUser) => {
    try {
      await offlineDb.cachedSessions.put({
        id: 'active_user',
        user: profile,
        cachedAt: new Date().toISOString(),
      });
    } catch {
      // IndexedDB unavailable
    }
  }, []);

  useEffect(() => {
    setTokenProvider(async () => {
      if (auth.currentUser) {
        return auth.currentUser.getIdToken();
      }
      return null;
    });

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        // Check if we have an active offline session cached and browser is offline
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const cached = await offlineDb.cachedSessions.get('active_user');
          if (cached?.user) {
            setUser(cached.user);
            setIsOfflineSession(true);
            setLoading(false);
            return;
          }
        }
        setLoading(false);
        return;
      }

      try {
        const idToken = await fbUser.getIdToken();
        setAuthToken(idToken);
        const res = await apiRequest<{ user: AuthUser }>('/api/auth/session', {
          method: 'POST',
          body: JSON.stringify({ restore: true }),
        });
        setUser(res.user);
        setIsOfflineSession(false);
        setError(null);
        await cacheUserProfile(res.user);
      } catch (err: any) {
        // If network is down, fall back to cached session profile in IndexedDB
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const cached = await offlineDb.cachedSessions.get('active_user');
          if (cached?.user) {
            setUser(cached.user);
            setIsOfflineSession(true);
            setLoading(false);
            return;
          }
        }
        setAuthToken(null);
        setUser(null);
        try {
          await offlineDb.cachedSessions.delete('active_user');
          await firebaseSignOut(auth);
        } catch {
          // ignore
        }
        if (err?.status !== 401) {
          setError(err?.message || 'Unable to verify your account.');
        }
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [cacheUserProfile]);

  const signInWithGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      setAuthToken(idToken);
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/session', { method: 'POST' });
      setUser(res.user);
      setIsOfflineSession(false);
      await cacheUserProfile(res.user);
    } catch (err: any) {
      setError(err?.message || 'Google sign-in failed.');
      setAuthToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const signInAsSeller = async (username: string, password: string) => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/auth/seller-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Invalid username or password.');
      }
      setAuthToken(body.token);
      setTokenProvider(null);
      setUser(body.user);
      setIsOfflineSession(false);
      await cacheUserProfile(body.user);
    } catch (err: any) {
      setError(err?.message || 'Sign in failed.');
      setAuthToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const signOut = async () => {
    setAuthToken(null);
    setUser(null);
    setIsOfflineSession(false);
    setError(null);
    try {
      await offlineDb.cachedSessions.delete('active_user');
    } catch {
      // ignore
    }
    try {
      await firebaseSignOut(auth);
    } catch {
      // ignore
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        isOfflineSession,
        signInWithGoogle,
        signInAsSeller,
        signOut,
        clearError: () => setError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
