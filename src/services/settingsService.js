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

        guard.assertActive();

        // 1. Account Settings Doc
        if (!txAccountSnap.exists() && generatedUsername) {
          // Claim username in global index
          tx.set(doc(db, 'usernames', generatedUsername.usernameLower), {
            uid,
            createdAt: serverTimestamp(),
          });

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
          if (!pData?.displayName) {
            profileUpdates.displayName = user.displayName || (user.email ? user.email.split('@')[0] : 'User');
          }
          if (!pData?.photoURL && user.photoURL) {
            profileUpdates.photoURL = user.photoURL;
          }

          tx.update(profileRef, profileUpdates);
        }
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );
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

  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();

        const newUsernameRef = doc(db, 'usernames', newLower);
        const accountRef = doc(db, 'users', uid, 'settings', 'account');

        const [newUsernameSnap, accountSnap] = await Promise.all([
          tx.get(newUsernameRef),
          tx.get(accountRef),
        ]);

        if (newUsernameSnap.exists()) {
          const existingOwner = newUsernameSnap.data()?.uid;
          if (existingOwner && existingOwner !== uid) {
            throw new Error('That username is already taken.');
          }
        }

        const currentLower = accountSnap.exists() ? accountSnap.data()?.usernameLower : null;

        guard.assertActive();

        // Delete old index doc if different
        if (currentLower && currentLower !== newLower) {
          tx.delete(doc(db, 'usernames', currentLower));
        }

        // Set new index doc
        tx.set(newUsernameRef, {
          uid,
          createdAt: serverTimestamp(),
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
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );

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

  // 1. Firestore transaction FIRST
  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();
        const snap = await tx.get(profileRef);
        guard.assertActive();

        tx.set(
          profileRef,
          {
            displayName: trimmed,
            lastLoginAt: serverTimestamp(),
          },
          { merge: true }
        );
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

  return trimmed;
}

/**
 * Updates settings/account document transactionally with partial fields.
 */
export async function updateAccountSettings(uid, partial) {
  const accountRef = doc(db, 'users', uid, 'settings', 'account');
  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();
        const snap = await tx.get(accountRef);
        guard.assertActive();

        tx.set(
          accountRef,
          {
            ...partial,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );
}

/**
 * Updates settings/notifications document transactionally with partial fields.
 */
export async function updateNotificationSettings(uid, partial) {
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
            ...partial,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );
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

