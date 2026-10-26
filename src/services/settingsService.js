import {
  doc,
  getDocFromServer,
  serverTimestamp,
  writeBatch,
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
import {
  DEFAULT_AVATAR_URL,
  isCloudinaryAvatarUrl,
  normalizeAvatarMode,
  resolveUserAvatar,
} from './avatar';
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

async function getOwnerRoomCodesForAvatarSync(uid) {
  let cached = getCachedUserRooms(uid);
  if (!cached) {
    cached = await getUserRooms(uid);
    if (cached) setCachedUserRooms(uid, cached);
  }
  return [...new Set((cached || []).filter((room) => Boolean(room.roomCode)).map((room) => room.roomCode))];
}

async function getChangedOwnerAvatarSnapshots(uid, photoURL) {
  const roomCodes = await getOwnerRoomCodesForAvatarSync(uid);
  if (roomCodes.length === 0) return [];

  const snapshots = await Promise.all(roomCodes.map((roomCode) =>
    withNetwork(getDocFromServer(doc(db, 'roomCodes', roomCode)), {
      timeoutMs: READ_WRITE_TIMEOUT_MS,
    })
  ));

  return snapshots.filter((snap) => {
    if (!snap.exists()) return false;
    const room = snap.data();
    return room.uid === uid &&
      (room.roomTitle !== undefined || room.ownerAvatar !== undefined) &&
      room.ownerAvatar !== photoURL;
  });
}

async function syncOwnerAvatarCopies(uid, photoURL) {
  const changedRooms = await getChangedOwnerAvatarSnapshots(uid, photoURL);
  if (changedRooms.length > 500) {
    throw new Error('Too many rooms to synchronize your avatar at once.');
  }
  if (changedRooms.length > 0) {
    const batch = writeBatch(db);
    changedRooms.forEach((roomSnap) => {
      batch.update(roomSnap.ref, { ownerAvatar: photoURL });
    });
    await withNetworkWrite(async (guard) => {
      guard.assertActive();
      await batch.commit();
      guard.assertActive();
    }, { timeoutMs: READ_WRITE_TIMEOUT_MS });
  }

  changedRooms.forEach((roomSnap) => {
    const cachedRoom = getCachedRoom(roomSnap.id);
    if (cachedRoom) setCachedRoom(roomSnap.id, { ...cachedRoom, ownerAvatar: photoURL });
  });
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

  // Up to 20 attempts, widening digit range if collisions occur
  for (let attempt = 0; attempt < 20; attempt++) {
    let digits;
    if (attempt < 10) {
      // Standard 4 digits: 1000-9999
      digits = Math.floor(1000 + Math.random() * 9000);
    } else if (attempt < 15) {
      // Widen to 5 digits: 10000-99999
      digits = Math.floor(10000 + Math.random() * 90000);
    } else {
      // Widen to 6 digits: 100000-999999
      digits = Math.floor(100000 + Math.random() * 900000);
    }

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

  // Fallback if collisions happen repeatedly: timestamp-based unique digits
  const fallbackDigits = Date.now().toString().slice(-6);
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

  let previousFriendCard = null;
  let nextFriendCard = null;
  let avatarUrlChanged = false;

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

        const profileData = txProfileSnap.exists() ? txProfileSnap.data() : {};
        const avatarMode = normalizeAvatarMode(currentAccount?.avatarMode, profileData.photoURL);
        const photoURL = resolveUserAvatar({
          avatarMode,
          photoURL: profileData.photoURL,
          googlePhotoURL: user.photoURL,
        });

        // 1. Account Settings Doc
        if (!txAccountSnap.exists() && generatedUsername) {
          // Write settings/account doc
          tx.set(accountRef, {
            username: generatedUsername.username,
            usernameLower: generatedUsername.usernameLower,
            avatarMode,
            profileColor: 'Purple',
            theme: 'Default',
            forceAutoplayMedia: false,
            autoplayAnimatedAvatars: true,
            updatedAt: serverTimestamp(),
          });
        } else if (currentAccount?.avatarMode !== avatarMode) {
          tx.set(accountRef, { avatarMode, updatedAt: serverTimestamp() }, { merge: true });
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

          const pData = profileData;
          const displayName = pData?.displayName || user.displayName || (user.email ? user.email.split('@')[0] : 'User');
          if (!pData?.displayName) {
            profileUpdates.displayName = displayName;
          }
          if (pData?.photoURL !== photoURL) {
            profileUpdates.photoURL = photoURL;
          }

          tx.update(profileRef, profileUpdates);
        }

        if (usernameRef) {
          const displayName = profileData?.displayName || user.displayName || (user.email ? user.email.split('@')[0] : 'User');
          const oldIndex = usernameSnap?.exists() ? usernameSnap.data() : null;
          const oldPhotoURL = cached?.profile && Object.prototype.hasOwnProperty.call(cached.profile, 'photoURL')
            ? cached.profile.photoURL
            : (oldIndex?.photoURL ?? profileData.photoURL ?? null);
          const oldName = cached?.profile?.displayName || oldIndex?.publicName || oldIndex?.displayName || profileData.displayName;
          previousFriendCard = createCurrentUserFriendCard({
            uid,
            username: cached?.account?.username || oldIndex?.username || username,
            profile: { ...profileData, displayName: oldName, photoURL: oldPhotoURL },
            displayName: oldName || displayName,
            user: { ...user, photoURL: oldPhotoURL },
          });
          nextFriendCard = createCurrentUserFriendCard({
            uid,
            username,
            profile: { ...profileData, displayName, photoURL },
            user,
          });
          avatarUrlChanged = oldPhotoURL !== photoURL;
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
        avatarMode: 'google',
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
  const finalAvatarMode = normalizeAvatarMode(finalAccount.avatarMode, pData.photoURL);
  const finalPhotoURL = resolveUserAvatar({
    avatarMode: finalAvatarMode,
    photoURL: pData.photoURL,
    googlePhotoURL: user.photoURL,
  });
  const finalProfile = {
    ...pData,
    displayName: pData.displayName || user.displayName || (user.email ? user.email.split('@')[0] : 'User'),
    photoURL: finalPhotoURL,
    hasPassword: hasPass,
    providers: liveProviders.length > 0 ? liveProviders : (hasPass ? ['password'] : ['google.com']),
  };

  if (avatarUrlChanged) {
    await syncOwnerAvatarCopies(uid, finalProfile.photoURL);
  }

  updateUserCache(uid, {
    profile: finalProfile,
    account: { ...finalAccount, avatarMode: finalAvatarMode },
    notifications: finalNotif,
    subscription: finalSub,
    docsEnsured: true,
    friendsIndexSynced: true,
  });

  if (accountSnap.exists() && accountSnap.data()?.avatarMode === 'custom' && !isCloudinaryAvatarUrl(profileSnap.data()?.photoURL)) {
    void deleteAvatarBlob(uid).catch(() => {});
  }
  if (previousFriendCard && nextFriendCard) {
    void fanoutFriendProfileChange(uid, previousFriendCard, nextFriendCard).catch(() => {});
  }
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
  let syncedAccount = serverAccount
  let previousFriendCard = null
  let nextFriendCard = null
  let avatarUrlChanged = false
  let discardLegacyLocalAvatar = false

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
        const avatarMode = normalizeAvatarMode(account.avatarMode, profile.photoURL)
        syncedAccount = { ...account, avatarMode }
        const photoURL = resolveUserAvatar({
          avatarMode,
          photoURL: profile.photoURL,
          googlePhotoURL: user.photoURL,
        })
        const index = indexSnap.exists() ? indexSnap.data() : null
        const oldUsername = cached?.account?.username || index?.username || account.username
        const oldName = cached?.profile?.displayName || index?.publicName || index?.displayName || profile.displayName
        const oldDisplayName = oldName || user.displayName || (user.email ? user.email.split('@')[0] : undefined)
        const oldPhotoURL = cached?.profile && Object.prototype.hasOwnProperty.call(cached.profile, 'photoURL')
          ? cached.profile.photoURL
          : (index?.photoURL ?? profile.photoURL ?? null)
        avatarUrlChanged = oldPhotoURL !== photoURL
        discardLegacyLocalAvatar = account.avatarMode === 'custom' && !isCloudinaryAvatarUrl(profile.photoURL)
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
        if (account.avatarMode !== avatarMode) {
          tx.set(accountRef, { avatarMode, updatedAt: serverTimestamp() }, { merge: true })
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

  if (avatarUrlChanged) {
    await syncOwnerAvatarCopies(uid, syncedProfile.photoURL)
  }

  updateUserCache(uid, {
    friendsIndexSynced: true,
    profile: syncedProfile,
    account: syncedAccount,
  })
  if (discardLegacyLocalAvatar) await deleteAvatarBlob(uid).catch(() => {})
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
        const avatarMode = normalizeAvatarMode(accountSnap.data()?.avatarMode, profileData.photoURL);
        const photoURL = resolveUserAvatar({
          avatarMode,
          photoURL: profileData.photoURL,
          googlePhotoURL: auth.currentUser?.photoURL,
        });
        publicProfile = { ...profileData, displayName, photoURL };
        previousFriendCard = createCurrentUserFriendCard({
          uid,
          username: currentUsername,
          profile: {
            ...profileData,
            displayName: profileData.displayName || cached?.profile?.displayName,
            photoURL: cached?.profile?.photoURL ?? profileData.photoURL ?? null,
          },
          displayName: cached?.profile?.displayName || profileData.displayName || auth.currentUser?.displayName,
          user: {
            ...auth.currentUser,
            photoURL: cached?.profile?.photoURL ?? profileData.photoURL ?? null,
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
  let resolvedPhotoURL = cached?.profile?.photoURL ?? null;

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
        const username = accountData?.username || cached?.account?.username;
        const usernameIndex = usernameSnap?.exists() ? usernameSnap.data() : null;
        const avatarMode = normalizeAvatarMode(accountData?.avatarMode, profileData.photoURL);
        const photoURL = resolveUserAvatar({
          avatarMode,
          photoURL: profileData.photoURL,
          googlePhotoURL: auth.currentUser?.photoURL,
        });
        resolvedPhotoURL = photoURL;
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
          user: { ...auth.currentUser, photoURL },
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
      photoURL: resolvedPhotoURL,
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
 * Writes the avatar mode and resolved URL to all canonical locations atomically.
 */
export async function updateUserAvatar(uid, { avatarMode, photoURL }) {
  if (!uid) throw new Error('Could not update avatar. Please try again.');

  const accountRef = doc(db, 'users', uid, 'settings', 'account');
  const profileRef = doc(db, 'users', uid, 'loginDetails', 'profile');
  const cached = getUserCache(uid);

  try {
    const [accountSnap, profileSnap] = await Promise.all([
      withNetwork(getDocFromServer(accountRef), { timeoutMs: READ_WRITE_TIMEOUT_MS }),
      withNetwork(getDocFromServer(profileRef), { timeoutMs: READ_WRITE_TIMEOUT_MS }),
    ]);
    if (!accountSnap.exists() || !profileSnap.exists()) {
      throw new Error('Could not update avatar. Please try again.');
    }

    const account = accountSnap.data();
    const profile = profileSnap.data();
    const usernameLower = account.usernameLower || cached?.account?.usernameLower;
    const username = account.username || cached?.account?.username;
    if (!usernameLower || !username) {
      throw new Error('Could not update avatar. Please refresh and try again.');
    }

    if (avatarMode === 'custom' && !isCloudinaryAvatarUrl(photoURL)) {
      throw new Error('The uploaded avatar URL is invalid. Please try again.');
    }
    const nextMode = normalizeAvatarMode(avatarMode, photoURL);
    const resolvedPhotoURL = resolveUserAvatar({
      avatarMode: nextMode,
      photoURL,
      googlePhotoURL: auth.currentUser?.photoURL,
    });
    const currentMode = normalizeAvatarMode(account.avatarMode, profile.photoURL);
    const currentPhotoURL = resolveUserAvatar({
      avatarMode: currentMode,
      photoURL: profile.photoURL,
      googlePhotoURL: auth.currentUser?.photoURL,
    });

    if (account.avatarMode === nextMode && profile.photoURL === resolvedPhotoURL) {
      const previousPhotoURL = cached?.profile?.photoURL || profile.photoURL || currentPhotoURL;
      updateUserCache(uid, {
        account: { ...account, avatarMode: nextMode },
        profile: { ...profile, photoURL: resolvedPhotoURL },
      });
      void deleteAvatarBlob(uid).catch(() => {});
      if (previousPhotoURL !== resolvedPhotoURL) {
        const previousFriendCard = createCurrentUserFriendCard({
          uid,
          username: cached?.account?.username || username,
          profile: { ...profile, photoURL: previousPhotoURL },
          displayName: cached?.profile?.displayName || profile.displayName,
          user: { ...auth.currentUser, photoURL: previousPhotoURL },
        });
        const nextFriendCard = createCurrentUserFriendCard({
          uid,
          username,
          profile: { ...profile, photoURL: resolvedPhotoURL },
          displayName: profile.displayName,
          user: { ...auth.currentUser, photoURL: resolvedPhotoURL },
        });
        void fanoutFriendProfileChange(uid, previousFriendCard, nextFriendCard).catch(() => {});
      }
      return;
    }

    const usernameRef = doc(db, 'usernames', usernameLower);
    const indexSnap = await withNetwork(getDocFromServer(usernameRef), {
      timeoutMs: READ_WRITE_TIMEOUT_MS,
    });
    const displayName = profile.displayName || username.split('#')[0] || 'User';
    const changedRooms = await getChangedOwnerAvatarSnapshots(uid, resolvedPhotoURL);
    if (changedRooms.length > 497) {
      throw new Error('Too many rooms to update your avatar at once. Please contact support.');
    }

    const batch = writeBatch(db);
    batch.set(accountRef, { avatarMode: nextMode, updatedAt: serverTimestamp() }, { merge: true });
    batch.set(profileRef, { photoURL: resolvedPhotoURL }, { merge: true });

    const index = indexSnap.exists() ? indexSnap.data() : null;
    batch.set(usernameRef, {
      uid,
      createdAt: index?.createdAt || serverTimestamp(),
      username,
      usernameLower,
      publicName: displayName,
      displayName,
      photoURL: resolvedPhotoURL,
    }, { merge: true });
    changedRooms.forEach((roomSnap) => {
      batch.update(roomSnap.ref, { ownerAvatar: resolvedPhotoURL });
    });

    await withNetworkWrite(async (guard) => {
      guard.assertActive();
      await batch.commit();
      guard.assertActive();
    }, { timeoutMs: READ_WRITE_TIMEOUT_MS });

    const previousFriendCard = createCurrentUserFriendCard({
      uid,
      username: cached?.account?.username || username,
      profile: {
        ...profile,
        displayName: cached?.profile?.displayName || profile.displayName,
        photoURL: cached?.profile?.photoURL || profile.photoURL || currentPhotoURL,
      },
      displayName: cached?.profile?.displayName || profile.displayName || displayName,
      user: { ...auth.currentUser, photoURL: cached?.profile?.photoURL || profile.photoURL || currentPhotoURL },
    });
    const nextFriendCard = createCurrentUserFriendCard({
      uid,
      username,
      profile: { ...profile, displayName, photoURL: resolvedPhotoURL },
      user: { ...auth.currentUser, photoURL: resolvedPhotoURL },
    });

    updateUserCache(uid, {
      account: { ...account, avatarMode: nextMode },
      profile: { ...profile, photoURL: resolvedPhotoURL },
      friendsIndexSynced: true,
    });

    const cachedRooms = getCachedUserRooms(uid);
    if (cachedRooms) {
      const changedRoomCodes = new Set(changedRooms.map((roomSnap) => roomSnap.id));
      setCachedUserRooms(uid, cachedRooms.map((room) => (
        changedRoomCodes.has(room.roomCode) ? { ...room, ownerAvatar: resolvedPhotoURL } : room
      )));
    }
    changedRooms.forEach((roomSnap) => {
      const room = getCachedRoom(roomSnap.id);
      if (room) setCachedRoom(roomSnap.id, { ...room, ownerAvatar: resolvedPhotoURL });
    });

    await deleteAvatarBlob(uid).catch(() => {});
    if (previousFriendCard.avatar !== nextFriendCard.avatar) {
      void fanoutFriendProfileChange(uid, previousFriendCard, nextFriendCard).catch(() => {});
    }
  } catch (error) {
    if (isNetworkError(error)) throw error;
    if (error?.message?.startsWith('Too many rooms') || error?.message?.startsWith('The uploaded avatar URL')) {
      throw error;
    }
    throw new Error('Could not save your avatar. Please try again.');
  }
}

/**
 * Updates settings/account document transactionally with partial fields.
 */
export async function updateAccountSettings(uid, partial) {
  const cached = getUserCache(uid);
  const currentAccount = cached?.account || {};

  if (Object.prototype.hasOwnProperty.call(partial, 'avatarMode') ||
      Object.prototype.hasOwnProperty.call(partial, 'photoURL')) {
    await updateUserAvatar(uid, {
      avatarMode: partial.avatarMode ?? currentAccount.avatarMode,
      photoURL: partial.photoURL ?? cached?.profile?.photoURL,
    });
    const otherSettings = Object.fromEntries(
      Object.entries(partial).filter(([key]) => key !== 'avatarMode' && key !== 'photoURL')
    );
    if (Object.keys(otherSettings).length > 0) {
      await updateAccountSettings(uid, otherSettings);
    }
    return;
  }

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

  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();
        await tx.get(accountRef);
        guard.assertActive();

        tx.set(
          accountRef,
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
    account: {
      ...currentAccount,
      ...changedFields,
    },
  });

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

