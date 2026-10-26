import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  getAdditionalUserInfo,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db, googleProvider } from './firebase';
import { generateUniqueUsername } from './settingsService';
import {
  withNetwork,
  withNetworkWrite,
  runGuardedTransaction,
  probeConnection,
  NetworkError,
  isNetworkError,
  getNetworkMessage,
  AUTH_TIMEOUT_MS,
  READ_WRITE_TIMEOUT_MS,
} from './networkUtils';
import {
  getUserCache,
  setUserCache,
  updateUserCache,
} from './roomCache';

// Shared auth verification in progress state and listeners
let isVerifyingAuthFlag = false;
const verifyingListeners = new Set();

export function setVerifyingAuth(val) {
  isVerifyingAuthFlag = Boolean(val);
  verifyingListeners.forEach((listener) => listener(isVerifyingAuthFlag));
}

export function getVerifyingAuth() {
  return isVerifyingAuthFlag;
}

export function subscribeVerifyingAuth(listener) {
  verifyingListeners.add(listener);
  return () => verifyingListeners.delete(listener);
}

const NO_ACCOUNT_MESSAGE = "You're new here! Create an account first, then log in with Google.";

/**
 * Creates the user record and loginDetails/profile in Firestore inside a guarded transaction.
 * Wrapped in withNetworkWrite to guarantee live connectivity and enforce timeout with cancellation.
 */
export async function createUserProfile(uid, profileData) {
  const userDocRef = doc(db, 'users', uid);
  const profileDocRef = doc(db, 'users', uid, 'loginDetails', 'profile');

  await withNetworkWrite(
    async (guard) => {
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();

        // 1. Root user doc with uid and createdAt
        tx.set(
          userDocRef,
          {
            uid,
            createdAt: serverTimestamp(),
          },
          { merge: true }
        );

        // 2. Subcollection loginDetails -> profile document
        tx.set(profileDocRef, {
          dateOfBirth: profileData.dateOfBirth || null,
          email: profileData.email || null,
          displayName: profileData.displayName || null,
          photoURL: profileData.photoURL || null,
          provider: profileData.provider || 'password',
          createdAt: serverTimestamp(),
          lastLoginAt: serverTimestamp(),
        });
      });
    },
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );

  const today = new Date().toISOString().slice(0, 10);
  setUserCache(uid, {
    profile: {
      dateOfBirth: profileData.dateOfBirth || null,
      email: profileData.email || null,
      displayName: profileData.displayName || null,
      photoURL: profileData.photoURL || null,
      provider: profileData.provider || 'password',
      providers: [profileData.provider || 'password'],
      hasPassword: profileData.provider === 'password',
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    },
    lastLoginDate: today,
    docsEnsured: false,
  });
}

/**
 * Checks whether the user's profile document exists in Firestore using server-sourced read.
 */
export async function getUserProfileExists(uid) {
  const cached = getUserCache(uid);
  if (cached && cached.profile) {
    return true;
  }

  const profileDocRef = doc(db, 'users', uid, 'loginDetails', 'profile');
  const snap = await withNetwork(
    getDocFromServer(profileDocRef),
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  );
  if (snap.exists()) {
    updateUserCache(uid, { profile: snap.data() });
    return true;
  }
  return false;
}

/**
 * Updates the lastLoginAt timestamp on the user's profile inside a guarded single-attempt transaction.
 * Skips the write if already updated on the same calendar day.
 */
export async function touchLastLogin(uid) {
  const today = new Date().toISOString().slice(0, 10);
  const cached = getUserCache(uid);
  if (cached && cached.lastLoginDate === today) {
    return;
  }

  try {
    const profileDocRef = doc(db, 'users', uid, 'loginDetails', 'profile');
    await withNetworkWrite(
      async (guard) => {
        await runGuardedTransaction(db, guard, async (tx) => {
          guard.assertActive();
          const snap = await tx.get(profileDocRef);
          guard.assertActive();
          if (snap.exists()) {
            tx.update(profileDocRef, {
              lastLoginAt: serverTimestamp(),
            });
          }
        });
      },
      { timeoutMs: READ_WRITE_TIMEOUT_MS }
    );
    updateUserCache(uid, { lastLoginDate: today });
  } catch (err) {
    // Only update existing profiles. Never fallback to setDoc to avoid orphan writes for unverified accounts.
    console.warn('touchLastLogin skipped:', err?.message || err);
  }
}

/**
 * Extracts and sanitizes default display name from an email address (portion before @).
 * Follows website display name rules: trimmed, prohibited characters stripped, max 32 chars.
 */
export function extractDefaultDisplayName(email) {
  const prefix = (typeof email === 'string' ? email.split('@')[0] : '').trim();
  let cleaned = prefix.replace(/[#/]/g, '').trim();
  if (!cleaned) cleaned = 'User';
  if (cleaned.length > 32) cleaned = cleaned.slice(0, 32);
  return cleaned;
}

/**
 * Creates full profile, settings, and atomic username reservation during email/password signup.
 * Guarantees profile is never left with null name or username.
 */
export async function createEmailUserFullProfile(user, { dateOfBirth, email, defaultDisplayName }) {
  const uid = user.uid;
  const userDocRef = doc(db, 'users', uid);
  const profileDocRef = doc(db, 'users', uid, 'loginDetails', 'profile');
  const accountDocRef = doc(db, 'users', uid, 'settings', 'account');
  const notifDocRef = doc(db, 'users', uid, 'settings', 'notifications');
  const subDocRef = doc(db, 'users', uid, 'settings', 'subscription');

  let usernameObj = null;
  try {
    usernameObj = await generateUniqueUsername(uid, defaultDisplayName);
  } catch (err) {
    console.warn('Failed to generate username during signup:', err?.message || err);
  }

  if (usernameObj) {
    let success = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const usernameRef = doc(db, 'usernames', usernameObj.usernameLower);
        await withNetworkWrite(
          async (guard) => {
            await runGuardedTransaction(db, guard, async (tx) => {
              guard.assertActive();

              const usernameSnap = await tx.get(usernameRef);
              guard.assertActive();

              if (usernameSnap.exists()) {
                const existingOwner = usernameSnap.data()?.uid;
                if (existingOwner && existingOwner !== uid) {
                  const error = new Error('Username collision');
                  error.code = 'username-collision';
                  throw error;
                }
              }

              // 1. Root user doc
              tx.set(
                userDocRef,
                {
                  uid,
                  createdAt: serverTimestamp(),
                },
                { merge: true }
              );

              // 2. Profile doc with default displayName
              tx.set(profileDocRef, {
                dateOfBirth: dateOfBirth || null,
                email: email || null,
                displayName: defaultDisplayName,
                photoURL: null,
                provider: 'password',
                createdAt: serverTimestamp(),
                lastLoginAt: serverTimestamp(),
              });

              // 3. Settings account doc
              tx.set(accountDocRef, {
                username: usernameObj.username,
                usernameLower: usernameObj.usernameLower,
                avatarMode: 'google',
                profileColor: 'Purple',
                theme: 'Default',
                forceAutoplayMedia: false,
                autoplayAnimatedAvatars: true,
                updatedAt: serverTimestamp(),
              });

              // 4. Notifications doc
              tx.set(notifDocRef, {
                pushSessionStart: false,
                emailSessionStart: true,
                updatedAt: serverTimestamp(),
              });

              // 5. Subscription doc
              tx.set(subDocRef, {
                plan: 'free',
                updatedAt: serverTimestamp(),
              });

              // 6. Username reservation doc in global usernames collection
              tx.set(usernameRef, {
                uid,
                createdAt: serverTimestamp(),
                username: usernameObj.username,
                usernameLower: usernameObj.usernameLower,
                publicName: defaultDisplayName,
                displayName: defaultDisplayName,
                photoURL: null,
              });
            });
          },
          { timeoutMs: READ_WRITE_TIMEOUT_MS }
        );

        const today = new Date().toISOString().slice(0, 10);
        setUserCache(uid, {
          profile: {
            dateOfBirth: dateOfBirth || null,
            email: email || null,
            displayName: defaultDisplayName,
            photoURL: null,
            provider: 'password',
            providers: ['password'],
            hasPassword: true,
            createdAt: new Date().toISOString(),
            lastLoginAt: new Date().toISOString(),
          },
          account: {
            username: usernameObj.username,
            usernameLower: usernameObj.usernameLower,
            avatarMode: 'google',
            profileColor: 'Purple',
            theme: 'Default',
            forceAutoplayMedia: false,
            autoplayAnimatedAvatars: true,
          },
          notifications: {
            pushSessionStart: false,
            emailSessionStart: true,
          },
          subscription: {
            plan: 'free',
          },
          lastLoginDate: today,
          docsEnsured: true,
        });

        success = true;
        break;
      } catch (err) {
        if (err?.code === 'username-collision' && attempt < 2) {
          usernameObj = await generateUniqueUsername(uid, defaultDisplayName);
          continue;
        }
        console.warn('Atomic profile with username write failed:', err?.message || err);
        break;
      }
    }

    if (success) return;
  }

  // Fallback: If username reservation failed, save profile with defaultDisplayName
  // so the account is created reliably and ensureSettingsDocs retries the username on login.
  await createUserProfile(uid, {
    dateOfBirth,
    email,
    displayName: defaultDisplayName,
    photoURL: null,
    provider: 'password',
  });
}

/**
 * Sign up with Email and Password + DOB.
 * Atomically deletes just-created Auth user if Firestore profile write fails or times out.
 */
export async function signUpWithEmail(email, password, dateOfBirth) {
  const trimmedEmail = email.trim();
  const defaultDisplayName = extractDefaultDisplayName(trimmedEmail);

  // Retry cleanup for any previously pending orphan user
  try {
    const orphanRaw = sessionStorage.getItem('pending_orphan_cleanup');
    if (orphanRaw) {
      const orphan = JSON.parse(orphanRaw);
      if (orphan?.email === trimmedEmail && auth.currentUser && auth.currentUser.uid === orphan.uid) {
        await withNetworkWrite(
          async (guard) => {
            await probeConnection();
            guard.assertActive();
            return await auth.currentUser.delete();
          },
          { timeoutMs: AUTH_TIMEOUT_MS }
        ).catch(() => {});
        sessionStorage.removeItem('pending_orphan_cleanup');
      }
    }
  } catch {
    // Ignore session cleanup storage errors
  }

  const userCredential = await withNetworkWrite(
    async (guard) => {
      await probeConnection();
      guard.assertActive();
      return await createUserWithEmailAndPassword(auth, trimmedEmail, password);
    },
    { timeoutMs: AUTH_TIMEOUT_MS }
  );
  const user = userCredential.user;

  // Set displayName on Firebase Auth profile immediately
  try {
    await updateProfile(user, { displayName: defaultDisplayName });
  } catch (authProfileErr) {
    console.warn('Failed to set displayName on Firebase Auth profile:', authProfileErr?.message || authProfileErr);
  }

  try {
    await createEmailUserFullProfile(user, {
      dateOfBirth,
      email: user.email,
      defaultDisplayName,
    });
  } catch (profileErr) {
    // Roll back by deleting the just-created Auth user
    try {
      await withNetworkWrite(
        async (guard) => {
          await probeConnection();
          guard.assertActive();
          return await user.delete();
        },
        { timeoutMs: AUTH_TIMEOUT_MS }
      );
      sessionStorage.removeItem('pending_orphan_cleanup');
    } catch (delErr1) {
      // Retry the delete once
      try {
        await withNetworkWrite(
          async (guard) => {
            await probeConnection();
            guard.assertActive();
            return await user.delete();
          },
          { timeoutMs: AUTH_TIMEOUT_MS }
        );
        sessionStorage.removeItem('pending_orphan_cleanup');
      } catch (delErr2) {
        // If it also fails, signOut and keep a small sessionStorage marker so the next signup/login retries cleanup
        sessionStorage.setItem('pending_orphan_cleanup', JSON.stringify({ uid: user.uid, email: user.email }));
      }
    }
    await signOut(auth).catch(() => {});
    throw profileErr;
  }

  return user;
}

/**
 * Log in with Email and Password.
 */
export async function loginWithEmail(email, password) {
  const userCredential = await withNetwork(
    signInWithEmailAndPassword(auth, email.trim(), password),
    { timeoutMs: AUTH_TIMEOUT_MS }
  );
  const user = userCredential.user;

  await touchLastLogin(user.uid);
  return user;
}

/**
 * Log in with Google (Used on /login)
 * Sets verification flag before popup to prevent premature redirects to /room.
 * Popup itself is user-driven (no timeout on popup window itself).
 * If profile check fails due to network error, signs out only (never deletes existing user).
 * If account doesn't exist, deletes newly created auth user and signs out.
 */
export async function loginWithGoogle() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NetworkError('offline');
  }

  setVerifyingAuth(true);

  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    const additionalInfo = getAdditionalUserInfo(result);
    const isNew = Boolean(additionalInfo?.isNewUser);

    let profileExists;
    try {
      profileExists = await getUserProfileExists(user.uid);
    } catch (readErr) {
      // Network problem during profile check: signOut only!
      // NEVER delete the Auth user unless isNewUser is true.
      if (isNew) {
        await withNetworkWrite(
          async (guard) => {
            await probeConnection();
            guard.assertActive();
            return await user.delete();
          },
          { timeoutMs: AUTH_TIMEOUT_MS }
        ).catch(() => {});
      }
      await signOut(auth).catch(() => {});
      throw readErr;
    }

    if (profileExists) {
      await touchLastLogin(user.uid);
      return user;
    } else {
      // Person never signed up -> Delete just-created auth user and ensure sign out is complete
      try {
        await withNetworkWrite(
          async (guard) => {
            await probeConnection();
            guard.assertActive();
            return await user.delete();
          },
          { timeoutMs: AUTH_TIMEOUT_MS }
        );
      } catch (delErr) {
        await signOut(auth).catch(() => {});
      }
      await signOut(auth).catch(() => {});

      const error = new Error(NO_ACCOUNT_MESSAGE);
      error.code = 'custom/no-account-found';
      throw error;
    }
  } finally {
    setVerifyingAuth(false);
  }
}

/**
 * Sign up with Google (Used on /signup/step-2)
 * Sets verification flag before popup to prevent premature redirect.
 * If new user -> writes profile with DOB. If profile write fails -> rolls back new Auth user.
 */
export async function signUpWithGoogle(dateOfBirth) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NetworkError('offline');
  }

  setVerifyingAuth(true);

  try {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    const additionalInfo = getAdditionalUserInfo(result);
    const isNew = Boolean(additionalInfo?.isNewUser);

    let profileExists;
    try {
      profileExists = await getUserProfileExists(user.uid);
    } catch (readErr) {
      if (isNew) {
        await withNetworkWrite(
          async (guard) => {
            await probeConnection();
            guard.assertActive();
            return await user.delete();
          },
          { timeoutMs: AUTH_TIMEOUT_MS }
        ).catch(() => {});
      }
      await signOut(auth).catch(() => {});
      throw readErr;
    }

    if (!profileExists || isNew) {
      try {
        await createUserProfile(user.uid, {
          dateOfBirth: dateOfBirth || null,
          email: user.email,
          displayName: user.displayName || null,
          photoURL: user.photoURL || null,
          provider: 'google.com',
        });
      } catch (profileErr) {
        if (isNew) {
          try {
            await withNetworkWrite(
              async (guard) => {
                await probeConnection();
                guard.assertActive();
                return await user.delete();
              },
              { timeoutMs: AUTH_TIMEOUT_MS }
            );
          } catch (delErr1) {
            await withNetworkWrite(
              async (guard) => {
                await probeConnection();
                guard.assertActive();
                return await user.delete();
              },
              { timeoutMs: AUTH_TIMEOUT_MS }
            ).catch(() => {});
          }
        }
        await signOut(auth).catch(() => {});
        throw profileErr;
      }
    } else {
      // Already has an account -> do NOT overwrite DOB, just touch lastLoginAt
      await touchLastLogin(user.uid);
    }

    return user;
  } finally {
    setVerifyingAuth(false);
  }
}

/**
 * Log out
 */
export async function logout() {
  await withNetwork(signOut(auth), { timeoutMs: AUTH_TIMEOUT_MS }).catch(() => {
    return signOut(auth).catch(() => {});
  });
}

/**
 * Maps Firebase error codes to short user-friendly messages.
 */
export function getAuthErrorMessage(error) {
  if (!error) return '';

  if (isNetworkError(error)) {
    return getNetworkMessage(error);
  }

  if (
    error.code === 'custom/no-account-found' ||
    error.message === NO_ACCOUNT_MESSAGE ||
    error.message === 'No account found. Please sign up first.'
  ) {
    return NO_ACCOUNT_MESSAGE;
  }

  switch (error.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Try again later.';
    case 'auth/network-request-failed':
      return 'No internet connection. Please check your network and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try logging in.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Invalid email format';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      // User closed popup or cancelled - ignore silently
      return null;
    default:
      return error.message || 'An unexpected error occurred. Please try again.';
  }
}
