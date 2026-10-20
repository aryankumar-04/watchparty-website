import {
  doc,
  getDocFromServer,
  serverTimestamp,
} from 'firebase/firestore';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  updatePassword,
  updateProfile,
  linkWithCredential,
  deleteUser,
} from 'firebase/auth';
import { auth, db, googleProvider } from './firebase';
import { deleteAvatarBlob } from './avatarStorage';
import { getVerifyingAuth } from './authService';
import {
  withNetwork,
  withNetworkWrite,
  runGuardedTransaction,
  probeConnection,
  NetworkError,
  isNetworkError,
  getNetworkMessage,
  READ_WRITE_TIMEOUT_MS,
  AUTH_TIMEOUT_MS,
} from './networkUtils';
import {
  getUserCache,
  setUserCache,
  updateUserCache,
  clearAllUserCache,
  getCachedUserRooms,
  setCachedUserRooms,
  getCachedRoom,
  setCachedRoom,
} from './roomCache';
import { getUserRooms } from './roomService';
import {
  createCurrentUserFriendCard,
  fanoutFriendProfileChange,
} from './friendsService';

/**
 * Helper to get the owner's room codes from cache or server for mirror sync.
 * Avoids any Firestore read if rooms are already cached in localStorage.
 */
async function getOwnerRoomCodesForSync(uid) {
  let cached = getCachedUserRooms(uid);
  if (!cached) {
    try {
      cached = await getUserRooms(uid);
      if (cached) setCachedUserRooms(uid, cached);
    } catch {
      cached = [];
    }
  }
  return (cached || []).filter((r) => Boolean(r.roomCode)).map((r) => r.roomCode);
}

// Constant list of user subcollections for cascading operations
export const USER_SUBCOLLECTIONS = ['loginDetails', 'settings'];

/**
 * Generates a unique Discord-style username (e.g. Name#1234).
 * Checks against the global usernames/{lower} collection using server-sourced reads until an untaken one is found.
 */
export async function generateUniqueUsername(uid, baseName) {
  let cleaned = (baseName || 'User')
    .replace(/[#/]/g, '')
    .trim();
  if (!cleaned) cleaned = 'User';
  if (cleaned.length > 25) cleaned = cleaned.substring(0, 25);

  for (let attempt = 0; attempt < 10; attempt++) {
    const digits = Math.floor(1000 + Math.random() * 9000);
    const candidate = `${cleaned}#${digits}`;
    const candidateLower = candidate.toLowerCase();

    const usernameSnap = await withNetwork(
      getDocFromServer(doc(db, 'usernames', candidateLower)),
      { timeoutMs: READ_WRITE_TIMEOUT_MS }
    ).catch((err) => {
      // If document doesn't exist, getDocFromServer throws or returns snap with exists() = false
      if (err?.code === 'not-found') return { exists: () => false, data: () => null };
      throw err;
    });

    if (!usernameSnap.exists() || usernameSnap.data()?.uid === uid) {
      return { username: candidate, usernameLower: candidateLower };
    }
  }

  // Fallback if collisions happen repeatedly
  const fallbackDigits = Date.now().toString().slice(-4);
  const fallback = `${cleaned}#${fallbackDigits}`;
  return { username: fallback, usernameLower: fallback.toLowerCase() };
}

/**
 * Ensures all required settings documents exist for a user.
 * Idempotent: safe to run on every login and app mount.
 * Uses server-sourced reads and guarded transactions wrapped in withNetworkWrite.
 */
export async function ensureSettingsDocs(user) {
  if (!user || !user.uid || getVerifyingAuth()) return;
  const uid = user.uid;

  const cached = getUserCache(uid);
  if (
    cached?.docsEnsured &&
    cached?.account &&
    cached?.notifications &&
    cached?.subscription &&
    cached?.profile
  ) {
    return;
  }

  const profileRef = doc(db, 'users', uid, 'loginDetails', 'profile');
  const profileSnap = await withNetwork(
    getDocFromServer(profileRef),
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );

  // Profile must exist. If not, this is an unverified user or registration is incomplete.
  if (!profileSnap.exists()) {
    return;
  }

  const accountRef = doc(db, 'users', uid, 'settings', 'account');
  const notifRef = doc(db, 'users', uid, 'settings', 'notifications');
  const subRef = doc(db, 'users', uid, 'settings', 'subscription');

  const [accountSnap, notifSnap, subSnap] = await Promise.all([
    withNetwork(getDocFromServer(accountRef), { timeoutMs: READ_WRITE_TIMEOUT_MS }).catch(() => ({ exists: () => false })),
    withNetwork(getDocFromServer(notifRef), { timeoutMs: READ_WRITE_TIMEOUT_MS }).catch(() => ({ exists: () => false })),
    withNetwork(getDocFromServer(subRef), { timeoutMs: READ_WRITE_TIMEOUT_MS }).catch(() => ({ exists: () => false })),
  ]);

  let generatedUsername = null;
  if (!accountSnap.exists()) {
    const preferredName =
      user.displayName ||
      profileSnap.data()?.displayName ||
      (user.email ? user.email.split('@')[0] : 'User');

    generatedUsername = await generateUniqueUsername(uid, preferredName);
  }

  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();

        const [txAccountSnap, txNotifSnap, txSubSnap, txProfileSnap] = await Promise.all([
          tx.get(accountRef),
          tx.get(notifRef),
          tx.get(subRef),
          tx.get(profileRef),
        ]);

        const currentAccount = txAccountSnap.exists() ? txAccountSnap.data() : null;
        const username = currentAccount?.username || generatedUsername?.username;
        const usernameLower = currentAccount?.usernameLower || generatedUsername?.usernameLower;
        const usernameRef = usernameLower ? doc(db, 'usernames', usernameLower) : null;
        const usernameSnap = usernameRef ? await tx.get(usernameRef) : null;

        guard.assertActive();

        // 1. Account Settings Doc
        if (!txAccountSnap.exists() && generatedUsername) {
          // Write settings/account doc
          tx.set(accountRef, {
            username: generatedUsername.username,
            usernameLower: generatedUsername.usernameLower,
            avatarMode: user.photoURL ? 'google' : 'none',
            profileColor: 'Purple',
            theme: 'Default',
            forceAutoplayMedia: false,
            autoplayAnimatedAvatars: true,
            updatedAt: serverTimestamp(),
          });
        }

        // 2. Notification Settings Doc
        if (!txNotifSnap.exists()) {
          tx.set(notifRef, {
            pushSessionStart: false,
            emailSessionStart: true,
            updatedAt: serverTimestamp(),
          });
        }

        // 3. Subscription Settings Doc
        if (!txSubSnap.exists()) {
          tx.set(subRef, {
            plan: 'free',
            updatedAt: serverTimestamp(),
          });
        }

        // 4. Ensure displayName and backfill/sync hasPassword & providers in loginDetails/profile
        if (txProfileSnap.exists()) {
          const hasPass = (user.providerData || []).some((p) => p.providerId === 'password');
          const liveProviders = (user.providerData || []).map((p) => p.providerId);
          const profileUpdates = {
            hasPassword: hasPass,
            providers: liveProviders.length > 0 ? liveProviders : (hasPass ? ['password'] : ['google.com']),
          };

          const pData = txProfileSnap.data();
          const displayName = pData?.displayName || user.displayName || (user.email ? user.email.split('@')[0] : 'User');
          const photoURL = user.photoURL || pData?.photoURL || null;
          if (!pData?.displayName) {
            profileUpdates.displayName = displayName;
          }
          if (pData?.photoURL !== photoURL) {
            profileUpdates.photoURL = photoURL;
          }

          tx.update(profileRef, profileUpdates);
        }

        if (usernameRef) {
          const profileData = txProfileSnap.exists() ? txProfileSnap.data() : {};
          const displayName = profileData?.displayName || user.displayName || (user.email ? user.email.split('@')[0] : 'User');
          const photoURL = user.photoURL || profileData?.photoURL || null;
          const oldIndex = usernameSnap?.exists() ? usernameSnap.data() : null;
          const nextIndex = {
            uid,
            createdAt: oldIndex?.createdAt || serverTimestamp(),
            username,
            usernameLower,
            publicName: displayName,
            displayName,
            photoURL,
          };
          const needsIndexSync = !oldIndex ||
            !oldIndex.createdAt ||
            oldIndex.username !== nextIndex.username ||
            oldIndex.usernameLower !== nextIndex.usernameLower ||
            oldIndex.publicName !== nextIndex.publicName ||
            oldIndex.displayName !== nextIndex.displayName ||
            (oldIndex.photoURL || null) !== nextIndex.photoURL;
          if (needsIndexSync) tx.set(usernameRef, nextIndex, { merge: true });
        }
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );

  const finalAccount = accountSnap.exists()
    ? accountSnap.data()
    : {
        username: generatedUsername?.username,
        usernameLower: generatedUsername?.usernameLower,
        avatarMode: user.photoURL ? 'google' : 'none',
        profileColor: 'Purple',
        theme: 'Default',
        forceAutoplayMedia: false,
        autoplayAnimatedAvatars: true,
      };

  const finalNotif = notifSnap.exists()
    ? notifSnap.data()
    : {
        pushSessionStart: false,
        emailSessionStart: true,
      };

  const finalSub = subSnap.exists()
    ? subSnap.data()
    : {
        plan: 'free',
      };

  const hasPass = (user.providerData || []).some((p) => p.providerId === 'password');
  const liveProviders = (user.providerData || []).map((p) => p.providerId);
  const pData = profileSnap.data() || {};
  const finalProfile = {
    ...pData,
    displayName: pData.displayName || user.displayName || (user.email ? user.email.split('@')[0] : 'User'),
    photoURL: user.photoURL || pData.photoURL || null,
    hasPassword: hasPass,
    providers: liveProviders.length > 0 ? liveProviders : (hasPass ? ['password'] : ['google.com']),
  };

  updateUserCache(uid, {
    profile: finalProfile,
    account: finalAccount,
    notifications: finalNotif,
    subscription: finalSub,
    docsEnsured: true,
    friendsIndexSynced: true,
  });
}

/**
 * Keeps the existing username index's public friend-card fields in sync with
 * the user's canonical account and profile documents.
 */
export async function syncUsernamePublicFields(user, currentDocs = {}) {
  if (!user?.uid) return
  const uid = user.uid
  const cached = getUserCache(uid)
  const serverProfile = currentDocs.profile || cached?.profile || {}
  const serverAccount = currentDocs.account || cached?.account || {}

  const profileRef = doc(db, 'users', uid, 'loginDetails', 'profile')
  const accountRef = doc(db, 'users', uid, 'settings', 'account')
  let syncedProfile = serverProfile
  let previousFriendCard = null
  let nextFriendCard = null

  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive()
        const [accountSnap, profileSnap] = await Promise.all([
          tx.get(accountRef),
          tx.get(profileRef),
        ])
        if (!accountSnap.exists() || !profileSnap.exists()) return

        const account = accountSnap.data()
        const profile = profileSnap.data()
        const usernameLower = account.usernameLower
        if (!usernameLower || !account.username) return
        const usernameRef = doc(db, 'usernames', usernameLower)
        const indexSnap = await tx.get(usernameRef)
        guard.assertActive()

        const displayName = profile.displayName || user.displayName || (user.email ? user.email.split('@')[0] : 'User')
        const photoURL = user.photoURL || profile.photoURL || null
        const index = indexSnap.exists() ? indexSnap.data() : null
        const oldUsername = index?.username || cached?.account?.username || account.username
        const oldName = index?.publicName || index?.displayName || cached?.profile?.displayName || profile.displayName
        const oldDisplayName = oldName || user.displayName || (user.email ? user.email.split('@')[0] : undefined)
        const oldPhotoURL = index && Object.prototype.hasOwnProperty.call(index, 'photoURL')
          ? index.photoURL
          : (cached?.profile?.photoURL || profile.photoURL || null)
        previousFriendCard = createCurrentUserFriendCard({
          uid,
          username: oldUsername,
          profile: { displayName: oldName, photoURL: oldPhotoURL },
          displayName: oldDisplayName,
          user: { ...user, photoURL: oldPhotoURL },
        })
        const profileNeedsSync = profile.displayName !== displayName || (profile.photoURL || null) !== photoURL
        if (profileNeedsSync) {
          tx.set(profileRef, { displayName, photoURL }, { merge: true })
        }

        const nextIndex = {
          uid,
          createdAt: index?.createdAt || serverTimestamp(),
          username: account.username,
          usernameLower,
          publicName: displayName,
          displayName,
          photoURL,
        }
        nextFriendCard = createCurrentUserFriendCard({
          uid,
          username: account.username,
          profile: { ...profile, displayName, photoURL },
          user,
        })
        const indexNeedsSync = !index ||
          !index.createdAt ||
          index.username !== nextIndex.username ||
          index.usernameLower !== nextIndex.usernameLower ||
          index.publicName !== nextIndex.publicName ||
          index.displayName !== nextIndex.displayName ||
          (index.photoURL || null) !== nextIndex.photoURL
        if (indexNeedsSync) tx.set(usernameRef, nextIndex, { merge: true })

        syncedProfile = { ...profile, displayName, photoURL }
      })
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  )

  updateUserCache(uid, {
    friendsIndexSynced: true,
    profile: syncedProfile,
  })
  if (previousFriendCard && nextFriendCard) {
    void fanoutFriendProfileChange(uid, previousFriendCard, nextFriendCard).catch(() => {})
  }
  return syncedProfile
}

/**
 * Updates username transactionally with global uniqueness validation.
 */
export async function setUsername(uid, newUsername) {
  const trimmed = (newUsername || '').trim();

  if (!trimmed) {
    throw new Error('Username cannot be empty.');
  }
  if (trimmed.length < 2 || trimmed.length > 32) {
    throw new Error('Username must be between 2 and 32 characters.');
  }
  if (trimmed.includes('/')) {
    throw new Error('Username cannot contain the "/" character.');
  }

  const newLower = trimmed.toLowerCase();

  const cached = getUserCache(uid);
  if (cached?.account?.username === trimmed) {
    return trimmed;
  }

  const roomCodes = await getOwnerRoomCodesForSync(uid);
  const roomCodeRefs = roomCodes.map((c) => doc(db, 'roomCodes', c));
  let publicProfile = cached?.profile || {};
  let previousFriendCard = null;
  let nextFriendCard = null;

  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();

        const newUsernameRef = doc(db, 'usernames', newLower);
        const accountRef = doc(db, 'users', uid, 'settings', 'account');
        const profileRef = doc(db, 'users', uid, 'loginDetails', 'profile');

        const [newUsernameSnap, accountSnap, profileSnap, ...roomSnaps] = await Promise.all([
          tx.get(newUsernameRef),
          tx.get(accountRef),
          tx.get(profileRef),
          ...roomCodeRefs.map((r) => tx.get(r)),
        ]);

        if (newUsernameSnap.exists()) {
          const existingOwner = newUsernameSnap.data()?.uid;
          if (existingOwner && existingOwner !== uid) {
            throw new Error('That username is already taken.');
          }
        }

        const currentLower = accountSnap.exists() ? accountSnap.data()?.usernameLower : null;
        const currentUsername = accountSnap.exists() ? accountSnap.data()?.username : cached?.account?.username;
        const profileData = profileSnap.exists() ? profileSnap.data() : {};
        const displayName = profileData.displayName || cached?.profile?.displayName || auth.currentUser?.displayName || trimmed.split('#')[0];
        const photoURL = auth.currentUser?.photoURL || profileData.photoURL || null;
        publicProfile = { ...profileData, displayName, photoURL };
        previousFriendCard = createCurrentUserFriendCard({
          uid,
          username: currentUsername,
          profile: {
            ...profileData,
            displayName: profileData.displayName || cached?.profile?.displayName,
            photoURL: profileData.photoURL || cached?.profile?.photoURL || null,
          },
          displayName: cached?.profile?.displayName || profileData.displayName || auth.currentUser?.displayName,
          user: {
            ...auth.currentUser,
            photoURL: profileData.photoURL || cached?.profile?.photoURL || null,
          },
        });
        nextFriendCard = createCurrentUserFriendCard({
          uid,
          username: trimmed,
          profile: publicProfile,
          user: auth.currentUser,
        });
        const profileUpdates = {};
        if (profileData.displayName !== displayName) profileUpdates.displayName = displayName;
        if ((profileData.photoURL || null) !== photoURL) profileUpdates.photoURL = photoURL;

        guard.assertActive();

        if (Object.keys(profileUpdates).length > 0) {
          tx.set(profileRef, profileUpdates, { merge: true });
        }

        // Delete old index doc if different
        if (currentLower && currentLower !== newLower) {
          tx.delete(doc(db, 'usernames', currentLower));
        }

        // Set new index doc
        tx.set(newUsernameRef, {
          uid,
          createdAt: newUsernameSnap.exists() ? (newUsernameSnap.data()?.createdAt || serverTimestamp()) : serverTimestamp(),
          username: trimmed,
          usernameLower: newLower,
          publicName: displayName,
          displayName,
          photoURL,
        });

        // Update settings/account doc
        tx.set(
          accountRef,
          {
            username: trimmed,
            usernameLower: newLower,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        // Update ownerUsername on owner's roomCodes documents with new mirror fields
        roomSnaps.forEach((roomSnap) => {
          if (!roomSnap.exists()) return;
          const data = roomSnap.data();
          if (data && (data.roomTitle !== undefined || data.ownerUsername !== undefined)) {
            tx.update(roomSnap.ref, { ownerUsername: trimmed });
          }
        });
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );

  updateUserCache(uid, {
    profile: {
      ...publicProfile,
    },
    account: {
      ...(cached?.account || {}),
      username: trimmed,
      usernameLower: newLower,
    },
    friendsIndexSynced: true,
  });
  if (previousFriendCard && nextFriendCard) {
    void fanoutFriendProfileChange(uid, previousFriendCard, nextFriendCard).catch(() => {});
  }

  const cachedRooms = getCachedUserRooms(uid);
  if (cachedRooms && cachedRooms.length > 0) {
    const updated = cachedRooms.map((r) => ({
      ...r,
      ...(r.ownerUsername !== undefined ? { ownerUsername: trimmed } : {}),
      username: trimmed,
    }));
    setCachedUserRooms(uid, updated);
  }
  roomCodes.forEach((code) => {
    const cRoom = getCachedRoom(code);
    if (cRoom) {
      setCachedRoom(code, {
        ...cRoom,
        ...(cRoom.ownerUsername !== undefined ? { ownerUsername: trimmed } : {}),
        username: trimmed,
      });
    }
  });

  return trimmed;
}

/**
 * Updates display name in loginDetails/profile and in Firebase Auth inside transaction.
 * Firestore transaction runs FIRST; Auth mutation runs SECOND after confirmation.
 */
export async function setDisplayName(uid, name) {
  const trimmed = (name || '').trim();
  if (!trimmed) {
    throw new Error('Name cannot be empty.');
  }
  if (trimmed.length > 32) {
    throw new Error('Name cannot exceed 32 characters.');
  }

  const profileRef = doc(db, 'users', uid, 'loginDetails', 'profile');

  const cached = getUserCache(uid);
  if (cached?.profile?.displayName === trimmed) {
    return trimmed;
  }

  const roomCodes = await getOwnerRoomCodesForSync(uid);
  const roomCodeRefs = roomCodes.map((c) => doc(db, 'roomCodes', c));
  let previousFriendCard = null;
  let nextFriendCard = null;

  // 1. Firestore transaction FIRST
  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();
        const [snap, accountSnap, ...roomSnaps] = await Promise.all([
          tx.get(profileRef),
          tx.get(doc(db, 'users', uid, 'settings', 'account')),
          ...roomCodeRefs.map((r) => tx.get(r)),
        ]);
        const accountData = accountSnap.exists() ? accountSnap.data() : null;
        const usernameLower = accountData?.usernameLower;
        const usernameRef = usernameLower ? doc(db, 'usernames', usernameLower) : null;
        const usernameSnap = usernameRef ? await tx.get(usernameRef) : null;
        guard.assertActive();

        const profileData = snap.exists() ? snap.data() : {};
        const photoURL = auth.currentUser?.photoURL || profileData.photoURL || null;
        const username = accountData?.username || cached?.account?.username;
        const usernameIndex = usernameSnap?.exists() ? usernameSnap.data() : null;
        const oldPhotoURL = usernameIndex && Object.prototype.hasOwnProperty.call(usernameIndex, 'photoURL')
          ? usernameIndex.photoURL
          : (cached?.profile?.photoURL || profileData.photoURL || null);
        const oldDisplayName = usernameIndex?.publicName || usernameIndex?.displayName ||
          cached?.profile?.displayName || profileData.displayName || auth.currentUser?.displayName;
        previousFriendCard = createCurrentUserFriendCard({
          uid,
          username,
          profile: {
            ...profileData,
            displayName: usernameIndex?.publicName || usernameIndex?.displayName || cached?.profile?.displayName || profileData.displayName,
            photoURL: oldPhotoURL,
          },
          displayName: oldDisplayName,
          user: {
            ...auth.currentUser,
            photoURL: oldPhotoURL,
          },
        });
        nextFriendCard = createCurrentUserFriendCard({
          uid,
          username,
          profile: { ...profileData, displayName: trimmed, photoURL },
          user: auth.currentUser,
        });

        tx.set(
          profileRef,
          {
            displayName: trimmed,
            photoURL,
            lastLoginAt: serverTimestamp(),
          },
          { merge: true }
        );

        if (usernameRef && accountData?.username) {
          tx.set(usernameRef, {
            uid,
            createdAt: usernameSnap?.exists() ? (usernameSnap.data()?.createdAt || serverTimestamp()) : serverTimestamp(),
            username: accountData.username,
            usernameLower,
            publicName: trimmed,
            displayName: trimmed,
            photoURL,
          });
        }

        // Update ownerName on owner's roomCodes documents with new mirror fields
        roomSnaps.forEach((roomSnap) => {
          if (!roomSnap.exists()) return;
          const data = roomSnap.data();
          if (data && (data.roomTitle !== undefined || data.ownerName !== undefined)) {
            tx.update(roomSnap.ref, { ownerName: trimmed });
          }
        });
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );

  // 2. Auth mutation (updateProfile) SECOND - only after Firestore succeeds
  if (auth.currentUser) {
    try {
      await withNetworkWrite(
        async (guard) => {
          await probeConnection();
          guard.assertActive();
          return await updateProfile(auth.currentUser, { displayName: trimmed });
        },
        { timeoutMs: AUTH_TIMEOUT_MS }
      );
    } catch (authErr1) {
      // Retry once if the Auth step fails
      try {
        await withNetworkWrite(
          async (guard) => {
            await probeConnection();
            guard.assertActive();
            return await updateProfile(auth.currentUser, { displayName: trimmed });
          },
          { timeoutMs: AUTH_TIMEOUT_MS }
        );
      } catch (authErr2) {
        console.warn('Auth updateProfile failed after Firestore transaction succeeded:', authErr2);
      }
    }
  }

  updateUserCache(uid, {
    profile: {
      ...(cached?.profile || {}),
      displayName: trimmed,
      photoURL: auth.currentUser?.photoURL || cached?.profile?.photoURL || null,
    },
    friendsIndexSynced: true,
  });
  if (previousFriendCard && nextFriendCard) {
    void fanoutFriendProfileChange(uid, previousFriendCard, nextFriendCard).catch(() => {});
  }

  const cachedRooms = getCachedUserRooms(uid);
  if (cachedRooms && cachedRooms.length > 0) {
    const updated = cachedRooms.map((r) => ({
      ...r,
      ...(r.ownerName !== undefined ? { ownerName: trimmed } : {}),
      name: trimmed,
    }));
    setCachedUserRooms(uid, updated);
  }
  roomCodes.forEach((code) => {
    const cRoom = getCachedRoom(code);
    if (cRoom) {
      setCachedRoom(code, {
        ...cRoom,
        ...(cRoom.ownerName !== undefined ? { ownerName: trimmed } : {}),
        name: trimmed,
      });
    }
  });

  return trimmed;
}

/**
 * Updates settings/account document transactionally with partial fields.
 */
export async function updateAccountSettings(uid, partial) {
  const cached = getUserCache(uid);
  const currentAccount = cached?.account || {};

  const changedFields = {};
  for (const [key, value] of Object.entries(partial)) {
    if (currentAccount[key] !== value) {
      changedFields[key] = value;
    }
  }

  if (Object.keys(changedFields).length === 0) {
    return;
  }

  const accountRef = doc(db, 'users', uid, 'settings', 'account');

  // If avatarMode or photoURL changed, sync ownerAvatar descriptor to owner's roomCodes documents with new fields
  const shouldSyncAvatar = changedFields.avatarMode !== undefined || partial.photoURL !== undefined;
  let roomCodes = [];
  let roomCodeRefs = [];
  let newOwnerAvatar = null;

  if (shouldSyncAvatar) {
    const rawMode = changedFields.avatarMode !== undefined ? changedFields.avatarMode : currentAccount.avatarMode;
    const mode = (rawMode === 'google' || rawMode === 'custom') ? rawMode : 'default';
    const googlePhoto = partial.photoURL || cached?.profile?.photoURL || auth.currentUser?.photoURL || null;
    newOwnerAvatar = {
      mode,
      ...(mode === 'google' && googlePhoto ? { photoURL: googlePhoto } : {}),
    };
    roomCodes = await getOwnerRoomCodesForSync(uid);
    roomCodeRefs = roomCodes.map((c) => doc(db, 'roomCodes', c));
  }

  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();
        const [snap, ...roomSnaps] = await Promise.all([
          tx.get(accountRef),
          ...roomCodeRefs.map((r) => tx.get(r)),
        ]);
        guard.assertActive();

        tx.set(
          accountRef,
          {
            ...changedFields,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        if (shouldSyncAvatar && newOwnerAvatar) {
          roomSnaps.forEach((roomSnap) => {
            if (!roomSnap.exists()) return;
            const data = roomSnap.data();
            if (data && (data.roomTitle !== undefined || data.ownerAvatar !== undefined)) {
              tx.update(roomSnap.ref, { ownerAvatar: newOwnerAvatar });
            }
          });
        }
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );

  updateUserCache(uid, {
    account: {
      ...currentAccount,
      ...changedFields,
    },
  });

  if (shouldSyncAvatar && newOwnerAvatar) {
    const cachedRooms = getCachedUserRooms(uid);
    if (cachedRooms && cachedRooms.length > 0) {
      const updated = cachedRooms.map((r) => ({
        ...r,
        ...(r.ownerAvatar !== undefined ? { ownerAvatar: newOwnerAvatar } : {}),
      }));
      setCachedUserRooms(uid, updated);
    }
    roomCodes.forEach((code) => {
      const cRoom = getCachedRoom(code);
      if (cRoom) {
        setCachedRoom(code, {
          ...cRoom,
          ...(cRoom.ownerAvatar !== undefined ? { ownerAvatar: newOwnerAvatar } : {}),
        });
      }
    });
  }
}

/**
 * Updates settings/notifications document transactionally with partial fields.
 */
export async function updateNotificationSettings(uid, partial) {
  const cached = getUserCache(uid);
  const currentNotif = cached?.notifications || {};

  const changedFields = {};
  for (const [key, value] of Object.entries(partial)) {
    if (currentNotif[key] !== value) {
      changedFields[key] = value;
    }
  }

  if (Object.keys(changedFields).length === 0) {
    return;
  }

  const notifRef = doc(db, 'users', uid, 'settings', 'notifications');
  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();
        const snap = await tx.get(notifRef);
        guard.assertActive();

        tx.set(
          notifRef,
          {
            ...changedFields,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );

  updateUserCache(uid, {
    notifications: {
      ...currentNotif,
      ...changedFields,
    },
  });
}

/**
 * Verifies current password of the authenticated user.
 */
export async function verifyCurrentPassword(currentPassword) {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No authenticated email user found.');
  }
  const cred = EmailAuthProvider.credential(user.email, currentPassword);
  await withNetworkWrite(
    async (guard) => {
      await probeConnection();
      guard.assertActive();
      return await reauthenticateWithCredential(user, cred);
    },
    { timeoutMs: AUTH_TIMEOUT_MS }
  );
  return true;
}

/**
 * Reauthenticates and changes user password.
 * Retries once if requires-recent-login is thrown.
 */
export async function changeUserPassword(currentPassword, newPassword) {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No authenticated email user found.');
  }

  const cred = EmailAuthProvider.credential(user.email, currentPassword);
  try {
    await withNetworkWrite(
      async (guard) => {
        await probeConnection();
        guard.assertActive();
        return await reauthenticateWithCredential(user, cred);
      },
      { timeoutMs: AUTH_TIMEOUT_MS }
    );
  } catch (err) {
    if (isNetworkError(err)) throw err;
    if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
      throw new Error('Current password is incorrect.');
    }
    throw err;
  }

  try {
    await withNetworkWrite(
      async (guard) => {
        await probeConnection();
        guard.assertActive();
        return await updatePassword(user, newPassword);
      },
      { timeoutMs: AUTH_TIMEOUT_MS }
    );
  } catch (updateErr) {
    if (isNetworkError(updateErr)) throw updateErr;
    if (updateErr.code === 'auth/requires-recent-login') {
      // Re-authenticate using current password and retry update once
      await withNetworkWrite(
        async (guard) => {
          await probeConnection();
          guard.assertActive();
          return await reauthenticateWithCredential(user, cred);
        },
        { timeoutMs: AUTH_TIMEOUT_MS }
      );
      await withNetworkWrite(
        async (guard) => {
          await probeConnection();
          guard.assertActive();
          return await updatePassword(user, newPassword);
        },
        { timeoutMs: AUTH_TIMEOUT_MS }
      );
    } else {
      throw updateErr;
    }
  }
}

/**
 * Helper to check if a user has an email/password credential linked.
 */
export function hasPasswordProvider(user) {
  if (!user || !user.providerData) return false;
  return user.providerData.some((p) => p.providerId === 'password');
}

/**
 * Links email/password credentials to an existing Google-only account.
 * Requires user to have re-authenticated first with Google.
 * Updates Firestore profile doc inside a guarded transaction.
 */
export async function createPasswordForGoogleUser(password) {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No authenticated user found.');
  }

  if (!password || password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }

  try {
    const credential = EmailAuthProvider.credential(user.email, password);
    await withNetworkWrite(
      async (guard) => {
        await probeConnection();
        guard.assertActive();
        return await linkWithCredential(user, credential);
      },
      { timeoutMs: AUTH_TIMEOUT_MS }
    );
  } catch (err) {
    if (isNetworkError(err)) throw err;
    if (err.code === 'auth/weak-password') {
      throw new Error('Password must be at least 8 characters.');
    }
    if (err.code === 'auth/requires-recent-login') {
      const e = new Error('Session expired. Please confirm with Google again.');
      e.code = 'requires-recent-login';
      throw e;
    }
    if (
      err.code === 'auth/credential-already-in-use' ||
      err.code === 'auth/email-already-in-use' ||
      err.code === 'auth/provider-already-linked'
    ) {
      throw new Error('A password is already set for this account.');
    }
    if (err.code === 'auth/user-mismatch') {
      throw new Error('Please sign in with the same Google account.');
    }
    throw err;
  }

  // Reload current user to sync providerData in Firebase Auth
  await withNetwork(user.reload(), { timeoutMs: AUTH_TIMEOUT_MS });

  // Update profile doc with hasPassword: true, providers, passwordCreatedAt inside guarded transaction
  const uid = user.uid;
  const liveProviders = (user.providerData || []).map((p) => p.providerId);
  const profileRef = doc(db, 'users', uid, 'loginDetails', 'profile');

  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();
        const snap = await tx.get(profileRef);
        guard.assertActive();

        tx.set(
          profileRef,
          {
            hasPassword: true,
            providers: liveProviders.length > 0 ? liveProviders : ['google.com', 'password'],
            passwordCreatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );

  updateUserCache(uid, {
    profile: {
      ...(getUserCache(uid)?.profile || {}),
      hasPassword: true,
      providers: liveProviders.length > 0 ? liveProviders : ['google.com', 'password'],
    },
  });
}

/**
 * Completely deletes the user account safely.
 * Connectivity and reauth verified first.
 * Firestore docs deleted in a single guarded transaction; Auth user deleted LAST.
 * If any step fails or times out, account is kept intact and can be retried.
 */
export async function deleteUserAccountCompletely(currentPassword) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NetworkError('offline');
  }
  await probeConnection();

  const user = auth.currentUser;
  if (!user) throw new Error('No authenticated user found.');
  const uid = user.uid;

  const hasPass = hasPasswordProvider(user);

  // 1. Reauthenticate first
  if (!hasPass) {
    try {
      await reauthenticateWithPopup(user, googleProvider);
    } catch (err) {
      if (isNetworkError(err)) throw err;
      if (err.code === 'auth/popup-closed-by-user' || err.code === 'auth/cancelled-popup-request') {
        throw new Error('Google verification cancelled.');
      }
      if (err.code === 'auth/user-mismatch') {
        throw new Error('Please sign in with the same Google account.');
      }
      throw err;
    }
  } else {
    if (!currentPassword) {
      throw new Error('Password is required to confirm deletion.');
    }
    try {
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await withNetworkWrite(
        async (guard) => {
          await probeConnection();
          guard.assertActive();
          return await reauthenticateWithCredential(user, cred);
        },
        { timeoutMs: AUTH_TIMEOUT_MS }
      );
    } catch (err) {
      if (isNetworkError(err)) throw err;
      if (err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
        throw new Error('Current password is incorrect.');
      }
      throw err;
    }
  }

  // 2. Atomically delete all Firestore user documents in a guarded single-attempt transaction
  const accountRef = doc(db, 'users', uid, 'settings', 'account');
  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();
        const accountSnap = await tx.get(accountRef);
        const usernameLower = accountSnap.exists() ? accountSnap.data()?.usernameLower : null;

        guard.assertActive();

        tx.delete(doc(db, 'users', uid, 'loginDetails', 'profile'));
        tx.delete(doc(db, 'users', uid, 'settings', 'account'));
        tx.delete(doc(db, 'users', uid, 'settings', 'notifications'));
        tx.delete(doc(db, 'users', uid, 'settings', 'subscription'));
        tx.delete(doc(db, 'users', uid));

        if (usernameLower) {
          tx.delete(doc(db, 'usernames', usernameLower));
        }
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );

  // 3. Delete browser-stored avatar blob
  await deleteAvatarBlob(uid).catch(() => {});

  // Purge all user & room cache for deleted account
  clearAllUserCache(uid);

  // 4. Delete Firebase Auth user LAST only if all prior steps succeeded and guard is active
  await withNetworkWrite(
    async (guard) => {
      await probeConnection();
      guard.assertActive();
      return await deleteUser(user);
    },
    { timeoutMs: AUTH_TIMEOUT_MS }
  );
}

