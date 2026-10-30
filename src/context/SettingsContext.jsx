import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { doc, getDocFromServer } from 'firebase/firestore';
import { auth, db } from '../services/firebase';
import { useAuth } from './AuthContext';
import {
  ensureSettingsDocs,
  setUsername as apiSetUsername,
  setDisplayName as apiSetDisplayName,
  updateAccountSettings as apiUpdateAccount,
  updateUserAvatar as apiUpdateUserAvatar,
  updateNotificationSettings as apiUpdateNotifications,
  changeUserPassword as apiChangePassword,
  verifyCurrentPassword as apiVerifyPassword,
  createPasswordForGoogleUser as apiCreatePassword,
  hasPasswordProvider,
  deleteUserAccountCompletely as apiDeleteAccount,
  syncUsernamePublicFields,
} from '../services/settingsService';
import { retryPendingFriendProfileFanout } from '../services/friendsService';
import { uploadAvatarToCloudinary } from '../services/cloudinaryAvatar';
import { DEFAULT_AVATAR_URL, normalizeAvatarMode, resolveUserAvatar } from '../services/avatar';
import {
  isNetworkError,
  getNetworkMessage,
  syncFromServer,
  withNetwork,
  READ_WRITE_TIMEOUT_MS,
} from '../services/networkUtils';
import { getUserCache, updateUserCache } from '../services/roomCache';

const SettingsContext = createContext(null);

export const THEME_CLASS_MAP = {
  'Default': 'theme-default',
  'Light': 'theme-light',
  'Black': 'theme-black',
  'Nostalgia': 'theme-nostalgia',
  'Mercury': 'theme-mercury',
  'Coffee Bean': 'theme-coffee-bean',
};

const getInitialTheme = () => {
  try {
    return localStorage.getItem('app_theme_update1') || 'Default';
  } catch {
    return 'Default';
  }
};

const DEFAULT_AVATAR = DEFAULT_AVATAR_URL;

const DEFAULT_ACCOUNT_SETTINGS = {
  username: '',
  usernameLower: '',
  avatarMode: 'google',
  profileColor: 'Purple',
  theme: 'Default',
  forceAutoplayMedia: false,
  autoplayAnimatedAvatars: true,
};

const DEFAULT_NOTIF_SETTINGS = {
  pushSessionStart: false,
  emailSessionStart: true,
};

const DEFAULT_SUB_SETTINGS = {
  plan: 'free',
};

export function SettingsProvider({ children }) {
  const { user, reloadUser, isVerifyingAuth } = useAuth();

  // Cache-first initialization
  const [profile, setProfile] = useState(() => {
    if (user?.uid) {
      return getUserCache(user.uid)?.profile || null;
    }
    return null;
  });
  const [accountSettings, setAccountSettings] = useState(() => {
    const initialTheme = getInitialTheme();
    if (user?.uid) {
      const cached = getUserCache(user.uid)?.account;
      if (cached) return { ...DEFAULT_ACCOUNT_SETTINGS, theme: cached.theme || initialTheme, ...cached };
    }
    return { ...DEFAULT_ACCOUNT_SETTINGS, theme: initialTheme };
  });
  const [notificationSettings, setNotificationSettings] = useState(() => {
    if (user?.uid) {
      const cached = getUserCache(user.uid)?.notifications;
      if (cached) return { ...DEFAULT_NOTIF_SETTINGS, ...cached };
    }
    return DEFAULT_NOTIF_SETTINGS;
  });
  const [subscriptionSettings, setSubscriptionSettings] = useState(() => {
    if (user?.uid) {
      const cached = getUserCache(user.uid)?.subscription;
      if (cached) return { ...DEFAULT_SUB_SETTINGS, ...cached };
    }
    return DEFAULT_SUB_SETTINGS;
  });

  // Track last confirmed server values to eliminate guesses on failure
  const lastServerProfileRef = useRef(null);
  const lastServerAccountSettingsRef = useRef(DEFAULT_ACCOUNT_SETTINGS);
  const lastServerNotifSettingsRef = useRef(DEFAULT_NOTIF_SETTINGS);
  const lastServerSubSettingsRef = useRef(DEFAULT_SUB_SETTINGS);

  // Set of doc references that had ambiguous failures to sync on reconnect
  const ambiguousDocsRef = useRef(new Set());

  const [avatarSrc, setAvatarSrc] = useState(DEFAULT_AVATAR);

  // Immediate false loading state if cache is present
  const [loading, setLoading] = useState(() => {
    if (user?.uid) {
      const cached = getUserCache(user.uid);
      return !(cached && cached.account);
    }
    return true;
  });
  const [settingsLoadError, setSettingsLoadError] = useState('');

  const syncedUidRef = useRef(null);
  const syncFailedRef = useRef(false);

  // Session sync: performs at most ONE server read per sign-in/reload session to sync documents into cache
  const syncUserDocsSession = useCallback(async (forced = false) => {
    if (!user || !user.uid || isVerifyingAuth) {
      if (!user) setLoading(false);
      return;
    }
    const uid = user.uid;

    if (!forced && syncedUidRef.current === uid) {
      return;
    }

    const cached = getUserCache(uid);

    try {
      // 1. Ensure settings documents exist (skips immediately if cache shows docsEnsured)
      await ensureSettingsDocs(user);

      // 2. Read user documents once from server to sync cache across devices
      const profileRef = doc(db, 'users', uid, 'loginDetails', 'profile');
      const accountRef = doc(db, 'users', uid, 'settings', 'account');
      const notifRef = doc(db, 'users', uid, 'settings', 'notifications');
      const subRef = doc(db, 'users', uid, 'settings', 'subscription');

      const [pSnap, aSnap, nSnap, sSnap] = await Promise.all([
        withNetwork(getDocFromServer(profileRef), { timeoutMs: READ_WRITE_TIMEOUT_MS }).catch(() => null),
        withNetwork(getDocFromServer(accountRef), { timeoutMs: READ_WRITE_TIMEOUT_MS }).catch(() => null),
        withNetwork(getDocFromServer(notifRef), { timeoutMs: READ_WRITE_TIMEOUT_MS }).catch(() => null),
        withNetwork(getDocFromServer(subRef), { timeoutMs: READ_WRITE_TIMEOUT_MS }).catch(() => null),
      ]);

      const newProfile = pSnap?.exists() ? pSnap.data() : (cached?.profile || null);
      const newAccount = aSnap?.exists() ? aSnap.data() : (cached?.account || null);
      const newNotif = nSnap?.exists() ? nSnap.data() : (cached?.notifications || null);
      const newSub = sSnap?.exists() ? sSnap.data() : (cached?.subscription || null);
      const syncedProfile = await syncUsernamePublicFields(user, {
        profile: newProfile,
        account: newAccount,
      }) || newProfile;
      const syncedAccount = getUserCache(uid)?.account || newAccount;
      void retryPendingFriendProfileFanout(uid).catch(() => {});

      if (syncedProfile) {
        lastServerProfileRef.current = syncedProfile;
        setProfile(syncedProfile);
      }
      if (syncedAccount) {
        lastServerAccountSettingsRef.current = { ...DEFAULT_ACCOUNT_SETTINGS, ...syncedAccount };
        setAccountSettings((prev) => ({ ...prev, ...syncedAccount }));
      }
      if (newNotif) {
        lastServerNotifSettingsRef.current = { ...DEFAULT_NOTIF_SETTINGS, ...newNotif };
        setNotificationSettings((prev) => ({ ...prev, ...newNotif }));
      }
      if (newSub) {
        lastServerSubSettingsRef.current = { ...DEFAULT_SUB_SETTINGS, ...newSub };
        setSubscriptionSettings((prev) => ({ ...prev, ...newSub }));
      }

      updateUserCache(uid, {
        profile: syncedProfile,
        account: syncedAccount,
        notifications: newNotif,
        subscription: newSub,
        docsEnsured: true,
      });

      syncedUidRef.current = uid;
      syncFailedRef.current = false;
      setSettingsLoadError('');
      setLoading(false);
    } catch (err) {
      console.warn('Session sync from server failed:', err);
      syncFailedRef.current = true;
      const currentCache = getUserCache(uid);
      if (currentCache && currentCache.account) {
        // Cache exists: never clear cache and do not show error to user
        setSettingsLoadError('');
      } else {
        const msg = isNetworkError(err) ? getNetworkMessage(err) : (err?.message || 'Network error');
        setSettingsLoadError(msg);
      }
      setLoading(false);
    }
  }, [user, isVerifyingAuth]);

  // Load from cache immediately and initiate single session sync
  useEffect(() => {
    if (!user || !user.uid) {
      setProfile(null);
      setAccountSettings({ ...DEFAULT_ACCOUNT_SETTINGS, theme: getInitialTheme() });
      setNotificationSettings(DEFAULT_NOTIF_SETTINGS);
      setSubscriptionSettings(DEFAULT_SUB_SETTINGS);
      setAvatarSrc(DEFAULT_AVATAR);
      syncedUidRef.current = null;
      setLoading(false);
      return;
    }

    const cached = getUserCache(user.uid);
    if (cached) {
      if (cached.profile) {
        lastServerProfileRef.current = cached.profile;
        setProfile(cached.profile);
      }
      if (cached.account) {
        const theme = cached.account.theme || getInitialTheme();
        lastServerAccountSettingsRef.current = { ...DEFAULT_ACCOUNT_SETTINGS, ...cached.account, theme };
        setAccountSettings({ ...DEFAULT_ACCOUNT_SETTINGS, theme, ...cached.account });
      }
      if (cached.notifications) {
        lastServerNotifSettingsRef.current = { ...DEFAULT_NOTIF_SETTINGS, ...cached.notifications };
        setNotificationSettings({ ...DEFAULT_NOTIF_SETTINGS, ...cached.notifications });
      }
      if (cached.subscription) {
        lastServerSubSettingsRef.current = { ...DEFAULT_SUB_SETTINGS, ...cached.subscription };
        setSubscriptionSettings({ ...DEFAULT_SUB_SETTINGS, ...cached.subscription });
      }
      setLoading(false);
    }

    syncUserDocsSession();
  }, [user?.uid, syncUserDocsSession]);

  // Auto-reconcile with server when browser fires the "online" event
  useEffect(() => {
    const handleOnline = async () => {
      if (!user || !user.uid || isVerifyingAuth) return;

      // Reload auth state
      if (auth.currentUser) {
        await auth.currentUser.reload().catch(() => {});
      }

      void retryPendingFriendProfileFanout(user.uid).catch(() => {});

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
              updateUserCache(user.uid, { profile: snap.data() });
            } else if (path.includes('settings/account')) {
              lastServerAccountSettingsRef.current = {
                ...lastServerAccountSettingsRef.current,
                ...snap.data(),
              };
              setAccountSettings((prev) => ({ ...prev, ...snap.data() }));
              updateUserCache(user.uid, { account: snap.data() });
            } else if (path.includes('settings/notifications')) {
              lastServerNotifSettingsRef.current = {
                ...lastServerNotifSettingsRef.current,
                ...snap.data(),
              };
              setNotificationSettings((prev) => ({ ...prev, ...snap.data() }));
              updateUserCache(user.uid, { notifications: snap.data() });
            } else if (path.includes('settings/subscription')) {
              lastServerSubSettingsRef.current = {
                ...lastServerSubSettingsRef.current,
                ...snap.data(),
              };
              setSubscriptionSettings((prev) => ({ ...prev, ...snap.data() }));
              updateUserCache(user.uid, { subscription: snap.data() });
            }
          });
        } catch (err) {
          console.error('Failed to sync from server on online event:', err);
        }
      }

      if (syncFailedRef.current || settingsLoadError) {
        syncUserDocsSession(true);
      }
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [settingsLoadError, user, isVerifyingAuth, syncUserDocsSession]);

  // Resolve from the UID-keyed settings cache and the current Auth profile.
  useEffect(() => {
    setAvatarSrc(resolveUserAvatar({
      avatarMode: accountSettings.avatarMode,
      photoURL: profile?.photoURL,
      googlePhotoURL: user?.photoURL,
    }));
  }, [user?.uid, user?.photoURL, accountSettings.avatarMode, profile?.photoURL]);

  // Apply theme class to document.body and persist to localStorage
  useEffect(() => {
    const currentTheme = accountSettings.theme || 'Default';
    const themeClass = THEME_CLASS_MAP[currentTheme] || 'theme-default';

    // Remove all theme-* classes from document.body
    Object.values(THEME_CLASS_MAP).forEach((cls) => {
      document.body.classList.remove(cls);
    });
    document.body.classList.add(themeClass);
    try {
      localStorage.setItem('app_theme_update1', currentTheme);
    } catch (e) {
      console.warn('Failed to save theme to localStorage:', e);
    }
  }, [accountSettings.theme]);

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

  const refreshAvatar = () => setAvatarSrc(resolveUserAvatar({
    avatarMode: accountSettings.avatarMode,
    photoURL: profile?.photoURL,
    googlePhotoURL: user?.photoURL,
  }));

  // Optimistic update with automatic revert to last confirmed server value
  const updateAccount = async (partial) => {
    if (!user) {
      setAccountSettings((cur) => ({ ...cur, ...partial }));
      return;
    }
    setAccountSettings((cur) => ({ ...cur, ...partial }));
    try {
      await apiUpdateAccount(user.uid, partial);
      const updatedCache = getUserCache(user.uid);
      if (updatedCache?.account) {
        setAccountSettings(updatedCache.account);
        lastServerAccountSettingsRef.current = updatedCache.account;
      }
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
      const updatedCache = getUserCache(user.uid);
      if (updatedCache?.notifications) {
        setNotificationSettings(updatedCache.notifications);
        lastServerNotifSettingsRef.current = updatedCache.notifications;
      }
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
      const res = await apiSetUsername(user.uid, newUsername);
      const updatedCache = getUserCache(user.uid);
      if (updatedCache?.account) {
        setAccountSettings(updatedCache.account);
        lastServerAccountSettingsRef.current = updatedCache.account;
      }
      return res;
    } catch (err) {
      ambiguousDocsRef.current.add(doc(db, 'users', user.uid, 'settings', 'account'));
      throw err;
    }
  };

  const changeDisplayName = async (newName) => {
    if (!user) return;
    try {
      const res = await apiSetDisplayName(user.uid, newName);
      const updatedCache = getUserCache(user.uid);
      if (updatedCache?.profile) {
        setProfile(updatedCache.profile);
        lastServerProfileRef.current = updatedCache.profile;
      }
      return res;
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
      const updatedCache = getUserCache(user?.uid);
      if (updatedCache?.profile) {
        setProfile(updatedCache.profile);
        lastServerProfileRef.current = updatedCache.profile;
      }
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
    const photoURL = await uploadAvatarToCloudinary(blob);
    try {
      await apiUpdateUserAvatar(user.uid, { avatarMode: 'custom', photoURL });
      const updatedCache = getUserCache(user.uid);
      if (updatedCache?.profile) {
        setProfile(updatedCache.profile);
        lastServerProfileRef.current = updatedCache.profile;
        setAvatarSrc(resolveUserAvatar({
          avatarMode: updatedCache.account?.avatarMode,
          photoURL: updatedCache.profile.photoURL,
          googlePhotoURL: user.photoURL,
        }));
      }
      if (updatedCache?.account) {
        setAccountSettings((cur) => ({ ...cur, ...updatedCache.account }));
        lastServerAccountSettingsRef.current = updatedCache.account;
      }
    } catch (err) {
      ambiguousDocsRef.current.add(doc(db, 'users', user.uid, 'loginDetails', 'profile'));
      ambiguousDocsRef.current.add(doc(db, 'users', user.uid, 'settings', 'account'));
      syncFailedRef.current = true;
      throw err;
    }
  };

  const removeAvatar = async () => {
    if (!user) return;
    try {
      await apiUpdateUserAvatar(user.uid, {
        avatarMode: 'removed',
        photoURL: DEFAULT_AVATAR,
      });
      const updatedCache = getUserCache(user.uid);
      if (updatedCache?.profile) {
        setProfile(updatedCache.profile);
        lastServerProfileRef.current = updatedCache.profile;
        setAvatarSrc(resolveUserAvatar({
          avatarMode: updatedCache.account?.avatarMode,
          photoURL: updatedCache.profile.photoURL,
          googlePhotoURL: user.photoURL,
        }));
      }
      if (updatedCache?.account) {
        setAccountSettings((cur) => ({ ...cur, ...updatedCache.account }));
        lastServerAccountSettingsRef.current = updatedCache.account;
      }
    } catch (err) {
      ambiguousDocsRef.current.add(doc(db, 'users', user.uid, 'loginDetails', 'profile'));
      ambiguousDocsRef.current.add(doc(db, 'users', user.uid, 'settings', 'account'));
      syncFailedRef.current = true;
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
    avatarMode: normalizeAvatarMode(accountSettings.avatarMode, profile?.photoURL),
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
