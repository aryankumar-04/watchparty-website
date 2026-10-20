import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../services/firebase';
import {
  logout as authLogout,
  getVerifyingAuth,
  setVerifyingAuth,
  subscribeVerifyingAuth,
} from '../services/authService';
import { clearAllUserCache, syncActiveUserCache } from '../services/roomCache';

const AuthContext = createContext({
  user: null,
  loading: true,
  isVerifyingAuth: false,
  setIsVerifyingAuth: () => {},
  logout: async () => {},
});

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isVerifying, setIsVerifying] = useState(getVerifyingAuth());

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      if (currentUser?.uid) {
        syncActiveUserCache(currentUser.uid);
      } else {
        clearAllUserCache();
      }
      setUser(currentUser);
      setLoading(false);
    });

    const unsubVerifying = subscribeVerifyingAuth(setIsVerifying);

    return () => {
      unsubscribe();
      unsubVerifying();
    };
  }, []);

  const logout = async () => {
    clearAllUserCache(user?.uid);
    await authLogout();
    setUser(null);
  };

  const reloadUser = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setUser(auth.currentUser);
    }
  };

  const value = {
    user,
    loading,
    isVerifyingAuth: isVerifying,
    setIsVerifyingAuth: setVerifyingAuth,
    logout,
    reloadUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
