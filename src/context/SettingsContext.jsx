import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../services/firebase';
import { useAuth } from './AuthContext';
import {
  ensureSettingsDocs,
  setUsername as apiSetUsername,
  setDisplayName as apiSetDisplayName,
  updateAccountSettings as apiUpdateAccount,
  updateNotificationSettings as apiUpdateNotifications,
  changeUserPassword as apiChangePassword,
  verifyCurrentPassword as apiVerifyPassword,
  createPasswordForGoogleUser as apiCreatePassword,
  hasPasswordProvider,
  deleteUserAccountCompletely as apiDeleteAccount,
} from '../services/settingsService';
import { getAvatarBlob, saveAvatarBlob, deleteAvatarBlob } from '../services/avatarStorage';
import { isNetworkError, getNetworkMessage, syncFromServer } from '../services/networkUtils';

const SettingsContext = createContext(null);

const DEFAULT_AVATAR = '/assets/design/dprofile.svg';

export function SettingsProvider({ children }) {
  const { user, reloadUser, isVerifyingAuth } = useAuth();

  const [profile, setProfile] = useState(null);
  const [accountSettings, setAccountSettings] = useState({
    username: '',
    usernameLower: '',
    avatarMode: 'none',
    profileColor: 'Purple',
    theme: 'Default',
    forceAutoplayMedia: false,
    autoplayAnimatedAvatars: true,
  });
  const [notificationSettings, setNotificationSettings] = useState({
    pushSessionStart: false,
    emailSessionStart: true,
  });
  const [subscriptionSettings, setSubscriptionSettings] = useState({
    plan: 'free',
  });

  // Track last confirmed server values to eliminate guesses on failure
  const lastServerProfileRef = useRef(null);
  const lastServerAccountSettingsRef = useRef({
    username: '',
    usernameLower: '',
    avatarMode: 'none',
    profileColor: 'Purple',
    theme: 'Default',
    forceAutoplayMedia: false,
    autoplayAnimatedAvatars: true,
  });
  const lastServerNotifSettingsRef = useRef({
    pushSessionStart: false,
    emailSessionStart: true,
  });
  const lastServerSubSettingsRef = useRef({
    plan: 'free',
  });

  // Set of doc references that had ambiguous failures to sync on reconnect
  const ambiguousDocsRef = useRef(new Set());

  const [avatarSrc, setAvatarSrc] = useState(DEFAULT_AVATAR);
  const [avatarBlobVersion, setAvatarBlobVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [settingsLoadError, setSettingsLoadError] = useState('');

  const prevBlobUrlRef = useRef(null);

  // 1. Ensure settings documents exist on user change and track network errors
  const loadSettingsDocs = useCallback(async () => {
    if (!user || !user.uid || isVerifyingAuth) {
      if (!user) setLoading(false);
      return;
    }

    try {
      await ensureSettingsDocs(user);
      setSettingsLoadError('');
    } catch (err) {
      if (isNetworkError(err)) {
        setSettingsLoadError(getNetworkMessage(err));
      } else {
        console.error('ensureSettingsDocs error:', err);
      }
      setLoading(false);
    }
  }, [user, isVerifyingAuth]);

  useEffect(() => {
    loadSettingsDocs();
  }, [loadSettingsDocs]);

  // Auto-reconcile with server when browser fires the "online" event
  useEffect(() => {
    const handleOnline = async () => {
      if (!user || !user.uid || isVerifyingAuth) return;

      // Reload auth state
      if (auth.currentUser) {
        await auth.currentUser.reload().catch(() => {});
      }

      // Re-read any ambiguous documents directly from the server
      if (ambiguousDocsRef.current.size > 0) {
        const refsToSync = Array.from(ambiguousDocsRef.current);
        ambiguousDocsRef.current.clear();

        try {
          const snaps = await syncFromServer(refsToSync);
          const snapArray = Array.isArray(snaps) ? snaps : [snaps];

          snapArray.forEach((snap) => {
            if (!snap || !snap.exists()) return;
            const path = snap.ref.path;
            if (path.includes('loginDetails/profile')) {
              lastServerProfileRef.current = snap.data();
              setProfile(snap.data());
            } else if (path.includes('settings/account')) {
              lastServerAccountSettingsRef.current = {
                ...lastServerAccountSettingsRef.current,
                ...snap.data(),
              };
              setAccountSettings((prev) => ({ ...prev, ...snap.data() }));
            } else if (path.includes('settings/notifications')) {
              lastServerNotifSettingsRef.current = {
                ...lastServerNotifSettingsRef.current,
                ...snap.data(),
              };
              setNotificationSettings((prev) => ({ ...prev, ...snap.data() }));
            } else if (path.includes('settings/subscription')) {
              lastServerSubSettingsRef.current = {
                ...lastServerSubSettingsRef.current,
                ...snap.data(),
              };
              setSubscriptionSettings((prev) => ({ ...prev, ...snap.data() }));
            }
          });
        } catch (err) {
          console.error('Failed to sync from server on online event:', err);
        }
      }

      if (settingsLoadError) {
        setSettingsLoadError('');
        setLoading(true);
        loadSettingsDocs();
      }
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [settingsLoadError, user, isVerifyingAuth, loadSettingsDocs]);

  // 2. Real-time Firestore listeners for user settings and profile
  // Ignore local pending writes so UI never shows or keeps an unsynced value
  useEffect(() => {
    if (!user || !user.uid || isVerifyingAuth) {
      if (!user) {
        setProfile(null);
        setAvatarSrc(DEFAULT_AVATAR);
        setLoading(false);
      }
      return;
    }

    const uid = user.uid;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid, 'loginDetails', 'profile'),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        if (snap.exists()) {
          const data = snap.data();
          lastServerProfileRef.current = data;
          setProfile(data);
        }
      },
      (err) => console.error('Profile snapshot error:', err)
    );

    const unsubAccount = onSnapshot(
      doc(db, 'users', uid, 'settings', 'account'),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        if (snap.exists()) {
          const data = snap.data();
          lastServerAccountSettingsRef.current = {
            ...lastServerAccountSettingsRef.current,
            ...data,
          };
          setAccountSettings((prev) => ({ ...prev, ...data }));
        }
      },
      (err) => console.error('Account snapshot error:', err)
    );

    const unsubNotif = onSnapshot(
      doc(db, 'users', uid, 'settings', 'notifications'),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        if (snap.exists()) {
          const data = snap.data();
          lastServerNotifSettingsRef.current = {
            ...lastServerNotifSettingsRef.current,
            ...data,
          };
          setNotificationSettings((prev) => ({ ...prev, ...data }));
        }
      },
      (err) => console.error('Notification snapshot error:', err)
    );

    const unsubSub = onSnapshot(
      doc(db, 'users', uid, 'settings', 'subscription'),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        if (snap.exists()) {
          const data = snap.data();
          lastServerSubSettingsRef.current = {
            ...lastServerSubSettingsRef.current,
            ...data,
          };
          setSubscriptionSettings((prev) => ({ ...prev, ...data }));
        }
        setLoading(false);
      },
      (err) => {
        console.error('Subscription snapshot error:', err);
        setLoading(false);
      }
    );

    return () => {
      unsubProfile();
      unsubAccount();
      unsubNotif();
      unsubSub();
    };
  }, [user, isVerifyingAuth]);

  // 3. Resolve Avatar Source based on avatarMode
  useEffect(() => {
    let isCancelled = false;

    async function resolveAvatar() {
      if (!user || !user.uid) {
        setAvatarSrc(DEFAULT_AVATAR);
        return;
      }

      const mode = accountSettings.avatarMode || (user.photoURL ? 'google' : 'none');
      const googlePhoto = profile?.photoURL || user.photoURL || null;

      if (mode === 'custom') {
        try {
          const blob = await getAvatarBlob(user.uid);
          if (isCancelled) return;
          if (blob) {
            if (prevBlobUrlRef.current) {
              URL.revokeObjectURL(prevBlobUrlRef.current);
            }
            const objectUrl = URL.createObjectURL(blob);
            prevBlobUrlRef.current = objectUrl;
            setAvatarSrc(objectUrl);
            return;
          }
        } catch (err) {
          console.error('Error loading custom avatar blob:', err);
        }
        // Fallback if custom blob not found
        setAvatarSrc(googlePhoto || DEFAULT_AVATAR);
      } else if (mode === 'google') {
        if (prevBlobUrlRef.current) {
          URL.revokeObjectURL(prevBlobUrlRef.current);
          prevBlobUrlRef.current = null;
        }
        setAvatarSrc(googlePhoto || DEFAULT_AVATAR);
      } else {
        // avatarMode === 'none' (never fallback to Google)
        if (prevBlobUrlRef.current) {
          URL.revokeObjectURL(prevBlobUrlRef.current);
          prevBlobUrlRef.current = null;
        }
        setAvatarSrc(DEFAULT_AVATAR);
      }
    }

    resolveAvatar();

    return () => {
      isCancelled = true;
    };
  }, [user, accountSettings.avatarMode, profile?.photoURL, avatarBlobVersion]);

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (prevBlobUrlRef.current) {
        URL.revokeObjectURL(prevBlobUrlRef.current);
      }
    };
  }, []);

  // Helpers
  const hasPassword = Boolean(
    profile?.hasPassword ||
    hasPasswordProvider(user) ||
    hasPasswordProvider(auth.currentUser)
  );

  const isGoogleUser = Boolean(
    user?.providerData?.some((p) => p.providerId === 'google.com') ||
    auth.currentUser?.providerData?.some((p) => p.providerId === 'google.com')
  );

  const isGoogleOnly = Boolean(isGoogleUser && !hasPassword);

  const displayName =
    profile?.displayName ||
    user?.displayName ||
    (accountSettings.username ? accountSettings.username.split('#')[0] : '') ||
    (user?.email ? user.email.split('@')[0] : 'User');

  const username = accountSettings.username || `${displayName}#0000`;
  const tag = username.includes('#') ? `#${username.split('#')[1]}` : '#0000';
  const nameOnly = username.includes('#') ? username.split('#')[0] : displayName;

  const refreshAvatar = () => setAvatarBlobVersion((v) => v + 1);

  // Optimistic update with automatic revert to last confirmed server value
  const updateAccount = async (partial) => {
    if (!user) return;
    setAccountSettings((cur) => ({ ...cur, ...partial }));
    try {
      await apiUpdateAccount(user.uid, partial);
    } catch (err) {
      // Revert to confirmed server values
      setAccountSettings((cur) => ({ ...cur, ...lastServerAccountSettingsRef.current }));
      ambiguousDocsRef.current.add(doc(db, 'users', user.uid, 'settings', 'account'));
      throw err;
    }
  };

  // Optimistic update with automatic revert to last confirmed server value
  const updateNotifications = async (partial) => {
    if (!user) return;
    setNotificationSettings((cur) => ({ ...cur, ...partial }));
    try {
      await apiUpdateNotifications(user.uid, partial);
    } catch (err) {
      // Revert to confirmed server values
      setNotificationSettings((cur) => ({ ...cur, ...lastServerNotifSettingsRef.current }));
      ambiguousDocsRef.current.add(doc(db, 'users', user.uid, 'settings', 'notifications'));
      throw err;
    }
  };

  const changeUsername = async (newUsername) => {
    if (!user) return;
    try {
      return await apiSetUsername(user.uid, newUsername);
    } catch (err) {
      ambiguousDocsRef.current.add(doc(db, 'users', user.uid, 'settings', 'account'));
      throw err;
    }
  };

  const changeDisplayName = async (newName) => {
    if (!user) return;
    try {
      return await apiSetDisplayName(user.uid, newName);
    } catch (err) {
      ambiguousDocsRef.current.add(doc(db, 'users', user.uid, 'loginDetails', 'profile'));
      throw err;
    }
  };

  const changePassword = async (currentPassword, newPassword) => {
    return await apiChangePassword(currentPassword, newPassword);
  };

  const createPassword = async (newPassword) => {
    try {
      await apiCreatePassword(newPassword);
      if (reloadUser) {
        await reloadUser();
      }
    } catch (err) {
      if (user?.uid) {
        ambiguousDocsRef.current.add(doc(db, 'users', user.uid, 'loginDetails', 'profile'));
      }
      throw err;
    }
  };

  const deleteAccount = async (currentPassword) => {
    return await apiDeleteAccount(currentPassword);
  };

  const verifyPassword = async (currentPassword) => {
    return await apiVerifyPassword(currentPassword);
  };

  const uploadCustomAvatar = async (blob) => {
    if (!user) return;
    await saveAvatarBlob(user.uid, blob);
    try {
      await updateAccount({ avatarMode: 'custom' });
      refreshAvatar();
    } catch (err) {
      const confirmedMode = lastServerAccountSettingsRef.current.avatarMode || 'none';
      setAccountSettings((cur) => ({ ...cur, avatarMode: confirmedMode }));
      throw err;
    }
  };

  const removeAvatar = async () => {
    if (!user) return;
    try {
      await updateAccount({ avatarMode: 'none' });
      await deleteAvatarBlob(user.uid).catch(() => {});
      refreshAvatar();
    } catch (err) {
      const confirmedMode = lastServerAccountSettingsRef.current.avatarMode || 'none';
      setAccountSettings((cur) => ({ ...cur, avatarMode: confirmedMode }));
      throw err;
    }
  };

  const value = {
    loading,
    settingsLoadError,
    user,
    profile,
    displayName,
    username,
    tag,
    nameOnly,
    email: user?.email || profile?.email || '',
    avatarSrc,
    avatarMode: accountSettings.avatarMode || 'none',
    profileColor: accountSettings.profileColor || 'Purple',
    theme: accountSettings.theme || 'Default',
    forceAutoplayMedia: Boolean(accountSettings.forceAutoplayMedia),
    autoplayAnimatedAvatars:
      accountSettings.autoplayAnimatedAvatars !== undefined
        ? Boolean(accountSettings.autoplayAnimatedAvatars)
        : true,
    notificationSettings,
    subscriptionSettings,
    isGoogleUser,
    hasPassword,
    isGoogleOnly,
    updateAccount,
    updateNotifications,
    changeUsername,
    changeDisplayName,
    changePassword,
    verifyPassword,
    createPassword,
    deleteAccount,
    uploadCustomAvatar,
    removeAvatar,
    refreshAvatar,
  };

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const context = useContext(SettingsContext);
  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }
  return context;
}
