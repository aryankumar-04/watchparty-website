import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  documentId,
  getDocFromServer,
  getDocsFromServer,
  onSnapshot,
  query,
  where,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  withNetwork,
  withNetworkWrite,
  runGuardedTransaction,
  READ_WRITE_TIMEOUT_MS,
  probeConnection,
} from './networkUtils';
import {
  BANNER_IMAGES,
  ROOM_AVATAR_COUNT,
  getCachedRoom,
  setCachedRoom,
  normalizeBannerIndex,
  getCustomRoomAvatarUrl,
  resolveRoomAvatarData,
  hasRoomAvatarImageData,
  resolveRoomsWithBanners,
  getUserCache,
  getCachedUserRooms,
  getCachedJoinedRooms,
  setCachedUserRooms,
  setCachedJoinedRooms,
  addJoinedRoomToCache,
  removeRoomFromCache,
  removeJoinedRoomFromCache,
  updateRoomInUserCache,
} from './roomCache';
import { deleteRoomAvatarBlob } from './avatarStorage';
import { uploadAvatarToCloudinary } from './cloudinaryAvatar';
import { resolveUserAvatar } from './avatar';

const CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const roomAccountAccessCache = new Map();

function getRoomAccountAccessKey(uid, roomCode) {
  return `${uid}:${roomCode}`;
}

export function rememberRoomAccountAccess(uid, roomCode, allowed = true) {
  if (!uid || !roomCode) return;
  roomAccountAccessCache.set(getRoomAccountAccessKey(uid, roomCode), Boolean(allowed));
}

/**
 * Generates a 10-character alphanumeric room code ([A-Za-z0-9]).
 */
export function generateRoomCode() {
  let result = '';
  const charsLength = CODE_CHARS.length;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(10);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 10; i++) {
      result += CODE_CHARS.charAt(bytes[i] % charsLength);
    }
  } else {
    for (let i = 0; i < 10; i++) {
      result += CODE_CHARS.charAt(Math.floor(Math.random() * charsLength));
    }
  }
  return result;
}

/**
 * Parses a room URL or raw code and extracts the 10-character room code.
 * Accepts full URLs (any host/domain/IP/port), links without protocol (localhost:port/room/..., ip:port/room/...),
 * path segments right after /room/, or raw 10-character code.
 * Trims whitespace and preserves case. Returns null if invalid.
 */
export function parseRoomCodeFromUrl(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  const match = trimmed.match(/(?:^|\/)room\/([A-Za-z0-9]{10})(?:[/?#]|$)/i);
  if (match) return match[1];
  if (/^[A-Za-z0-9]{10}$/.test(trimmed)) return trimmed;
  return null;
}

/**
 * Validates that room name is non-empty and unique within that same user's rooms.
 * Performed against server (getDocsFromServer) before initiating guarded write.
 * Matches names case-insensitively.
 */
export async function checkRoomNameUnique(uid, roomTitle, excludeRoomId = null) {
  if (!roomTitle || !roomTitle.trim()) {
    throw new Error('Room name is required.');
  }

  const normalized = roomTitle.trim().toLowerCase();
  const roomsRef = collection(db, 'users', uid, 'rooms');

  const snapshot = await withNetwork(getDocsFromServer(roomsRef), {
    timeoutMs: READ_WRITE_TIMEOUT_MS,
  });

  const duplicate = snapshot.docs.some((docSnap) => {
    if (excludeRoomId && docSnap.id === excludeRoomId) return false;
    const data = docSnap.data();
    const existingTitle = (data.roomTitle || data.name || '').trim().toLowerCase();
    return existingTitle === normalized;
  });

  if (duplicate) {
    throw new Error('A room with this name already exists.');
  }
}

function resolveRoomAppearance(room, lookupData = null) {
  return {
    bannerIndex:
      normalizeBannerIndex(room?.bannerIndex) ??
      normalizeBannerIndex(lookupData?.bannerIndex) ??
      1,
    ...resolveRoomAvatarData(room, lookupData),
  };
}

function hasResolvedRoomAvatarData(room) {
  return hasRoomAvatarImageData(room);
}

async function resolveRoomsWithRoomCodeFallback(rooms = []) {
  return Promise.all(rooms.map(async (room) => {
    const currentBannerIndex = normalizeBannerIndex(room.bannerIndex);
    if (currentBannerIndex && hasResolvedRoomAvatarData(room)) {
      return resolveRoomsWithBanners([{ ...room, roomAvatarResolved: true }])[0];
    }

    const roomCode = room.roomCode || (room.isJoined ? room.id : null);
    let lookupData = null;

    if (roomCode) {
      const cachedLookup = getCachedRoom(roomCode);
      if (
        normalizeBannerIndex(cachedLookup?.bannerIndex) &&
        hasResolvedRoomAvatarData(cachedLookup)
      ) {
        lookupData = cachedLookup;
      } else {
        try {
          const lookupSnap = await withNetwork(
            getDocFromServer(doc(db, 'roomCodes', roomCode)),
            { timeoutMs: READ_WRITE_TIMEOUT_MS }
          );
          if (lookupSnap.exists()) lookupData = lookupSnap.data();
        } catch {
          // Keep the stored room values and use display defaults if lookup is unavailable.
        }
      }
    }

    const appearance = resolveRoomAppearance(room, lookupData);
    return resolveRoomsWithBanners([{
      ...room,
      ...appearance,
      roomAvatarResolved: true,
    }])[0];
  }));
}

/**
 * Creates a room and its global roomCode lookup in ONE guarded transaction.
 * Strictly adheres to single-attempt guarded transaction rule (no setDoc / updateDoc / writeBatch).
 * Writes complete public mirror into roomCodes/{finalCode} for new rooms.
 */
export async function createRoom({
  uid,
  userDisplayName,
  username,
  roomTitle,
  roomAvatarBlob = null,
  roomAvatarUrl = null,
  roomAvatarPublicId = null,
  onRoomAvatarUploaded = null,
  visibility = 'public',
  ownerAvatar = null,
}) {
  if (!uid) throw new Error('User UID is required.');
  if (!roomTitle || !roomTitle.trim()) throw new Error('Room name is required.');

  const trimmedTitle = roomTitle.trim();
  const creatorName = (userDisplayName || 'User').trim();
  const creatorUsername = (username || creatorName).trim();
  const normalizedVisibility = visibility === 'public' ? 'public' : 'private';
  let customRoomAvatarUrl = roomAvatarUrl
    ? getCustomRoomAvatarUrl({ roomAvatar: true, roomAvatarUrl })
    : null;
  if (roomAvatarUrl && !customRoomAvatarUrl) {
    throw new Error('The room avatar upload did not return a valid image URL. Please try again.');
  }

  const userCache = getUserCache(uid);
  const resolvedOwnerAvatar = ownerAvatar || resolveUserAvatar({
    avatarMode: userCache?.account?.avatarMode,
    photoURL: userCache?.profile?.photoURL,
    googlePhotoURL: auth.currentUser?.photoURL,
  });

  // Pre-validate room-name uniqueness before choosing independent random appearance indices.
  await checkRoomNameUnique(uid, trimmedTitle);
  if (!customRoomAvatarUrl && roomAvatarBlob) {
    const uploadedUrl = await uploadAvatarToCloudinary(roomAvatarBlob, {
      publicId: roomAvatarPublicId,
    });
    customRoomAvatarUrl = getCustomRoomAvatarUrl({ roomAvatar: true, roomAvatarUrl: uploadedUrl });
    if (!customRoomAvatarUrl) {
      throw new Error('The room avatar upload did not return a valid image URL. Please try again.');
    }
    onRoomAvatarUploaded?.(customRoomAvatarUrl);
  }

  const bannerIndex = Math.floor(Math.random() * BANNER_IMAGES.length) + 1;
  const avatarIndex = customRoomAvatarUrl
    ? null
    : Math.floor(Math.random() * ROOM_AVATAR_COUNT) + 1;

  return await withNetworkWrite(async (guard) => {
    guard.assertActive();

    // Prepare room document reference with auto-generated ID
    const roomRef = doc(collection(db, 'users', uid, 'rooms'));
    const roomId = roomRef.id;

    return await runGuardedTransaction(db, guard, async (tx) => {
      guard.assertActive();

      // Find an untaken roomCode inside the transaction
      let finalCode = '';
      let lookupRef = null;
      let isCodeUnique = false;

      for (let attempt = 0; attempt < 5; attempt++) {
        guard.assertActive();
        const candidateCode = generateRoomCode();
        const candidateLookupRef = doc(db, 'roomCodes', candidateCode);

        const snap = await tx.get(candidateLookupRef);
        if (!snap.exists()) {
          finalCode = candidateCode;
          lookupRef = candidateLookupRef;
          isCodeUnique = true;
          break;
        }
      }

      if (!isCodeUnique || !finalCode || !lookupRef) {
        throw new Error('Failed to generate a unique room code. Please try again.');
      }

      // Assert active once more before all writes
      guard.assertActive();

      const createdAtTimestamp = serverTimestamp();

      // 1. Write the room document under users/{uid}/rooms/{roomId}
      tx.set(roomRef, {
        name: creatorName,
        username: creatorUsername,
        createdAt: createdAtTimestamp,
        roomTitle: trimmedTitle,
        roomAvatar: Boolean(customRoomAvatarUrl),
        ...(customRoomAvatarUrl ? { roomAvatarUrl: customRoomAvatarUrl } : {}),
        roomCode: finalCode,
        bannerIndex,
        ...(avatarIndex ? { avatarIndex } : {}),
        admins: [],
        maxMembers: 10,
        memberCount: 1,
        visibility: normalizedVisibility,
      });

      // 2. Write the global lookup document under roomCodes/{finalCode} (complete public mirror for new rooms)
      tx.set(lookupRef, {
        uid,
        roomId,
        roomCode: finalCode,
        roomTitle: trimmedTitle,
        bannerIndex,
        ...(avatarIndex ? { avatarIndex } : {}),
        roomAvatar: Boolean(customRoomAvatarUrl),
        ...(customRoomAvatarUrl ? { roomAvatarUrl: customRoomAvatarUrl } : {}),
        admins: [],
        maxMembers: 10,
        visibility: normalizedVisibility,
        ownerName: creatorName,
        ownerUsername: creatorUsername,
        ownerAvatar: resolvedOwnerAvatar,
        createdAt: createdAtTimestamp,
      });

      guard.assertActive();

      return {
        id: roomId,
        roomId,
        roomCode: finalCode,
        bannerIndex,
        ...(avatarIndex ? { avatarIndex } : {}),
        roomTitle: trimmedTitle,
        name: creatorName,
        username: creatorUsername,
        ownerName: creatorName,
        ownerUsername: creatorUsername,
        ownerAvatar: resolvedOwnerAvatar,
        roomAvatar: Boolean(customRoomAvatarUrl),
        ...(customRoomAvatarUrl ? { roomAvatarUrl: customRoomAvatarUrl } : {}),
        admins: [],
        visibility: normalizedVisibility,
        createdAt: new Date().toISOString(),
      };
    });
  });
}

/**
 * Resolves a room by its 10-character room code.
 * Checks cache first unless the caller requests a fresh room-code read.
 * For new rooms with a complete mirror: 1 Firestore read of roomCodes/{code} directly.
 * Missing appearance fields fall back to users/{uid}/rooms/{roomId} without writing defaults.
 */
export async function getRoomByCode(roomCode, { forceRefresh = false, onRoomMissing } = {}) {
  if (!roomCode || typeof roomCode !== 'string') return null;

  // 1. Check browser cache first
  const cached = getCachedRoom(roomCode);
  if (
    !forceRefresh &&
    cached &&
    normalizeBannerIndex(cached.bannerIndex) &&
    hasResolvedRoomAvatarData(cached)
  ) {
    return cached;
  }

  // 2. Read lookup document from server
  const lookupRef = doc(db, 'roomCodes', roomCode);
  const lookupSnap = await withNetwork(getDocFromServer(lookupRef), {
    timeoutMs: READ_WRITE_TIMEOUT_MS,
  }).catch(() => null);

  if (!lookupSnap) {
    return cached ? { ...cached, roomAvatarResolved: true } : null;
  }
  if (!lookupSnap.exists()) {
    await onRoomMissing?.();
    return null;
  }

  return resolveRoomLookupData(roomCode, lookupSnap.data());
}

async function resolveRoomLookupData(roomCode, lookupData) {
  const { uid, roomId } = lookupData || {};
  if (!uid || !roomId) return null;

  // 3. Mirror check: if roomCodes has new fields, return directly with 0 extra reads!
  if (lookupData.roomTitle !== undefined || lookupData.ownerName !== undefined) {
    let roomFallback = null;
    if (
      !normalizeBannerIndex(lookupData.bannerIndex) ||
      !hasResolvedRoomAvatarData(lookupData)
    ) {
      const roomRef = doc(db, 'users', uid, 'rooms', roomId);
      const roomSnap = await withNetwork(getDocFromServer(roomRef), {
        timeoutMs: READ_WRITE_TIMEOUT_MS,
      }).catch(() => null);
      if (roomSnap?.exists()) roomFallback = roomSnap.data();
    }

    const appearance = resolveRoomAppearance(lookupData, roomFallback);
    const roomData = {
      id: roomId,
      roomId,
      roomCode,
      uid,
      name: lookupData.ownerName || lookupData.name || 'Owner',
      username: lookupData.ownerUsername || lookupData.username || '',
      ownerName: lookupData.ownerName || lookupData.name || 'Owner',
      ownerUsername: lookupData.ownerUsername || lookupData.username || '',
      ownerAvatar: lookupData.ownerAvatar || null,
      roomTitle: lookupData.roomTitle,
      description: lookupData.description ?? roomFallback?.description ?? '',
      ...appearance,
      roomAvatarResolved: true,
      admins: Array.isArray(lookupData.admins) ? lookupData.admins : [],
      maxMembers: lookupData.maxMembers || 10,
      visibility: lookupData.visibility || 'public',
      createdAt: lookupData.createdAt,
    };

    setCachedRoom(roomCode, roomData);
    return roomData;
  }

  // 4. Fallback for old rooms lacking mirror fields: read room document from server
  const roomRef = doc(db, 'users', uid, 'rooms', roomId);
  const roomSnap = await withNetwork(getDocFromServer(roomRef), {
    timeoutMs: READ_WRITE_TIMEOUT_MS,
  }).catch(() => null);

  if (!roomSnap || !roomSnap.exists()) {
    return null;
  }

  const rawRoomData = {
    id: roomId,
    uid,
    roomCode,
    ...roomSnap.data(),
  };
  const roomData = {
    ...rawRoomData,
    ...resolveRoomAppearance(lookupData, rawRoomData),
    roomAvatarResolved: true,
  };

  // Cache permanently for zero future reads
  setCachedRoom(roomCode, roomData);

  return roomData;
}

/**
 * Watches the public room record and resolves its display data from each snapshot.
 * A missing cached snapshot is not authoritative; only a server-confirmed deletion
 * is reported to callers.
 */
export function subscribeToRoomCode(roomCode, { onRoom, onMissing, onError } = {}) {
  if (!roomCode || typeof roomCode !== 'string') return () => {};

  let active = true;
  let version = 0;
  let missingReported = false;
  const unsubscribe = onSnapshot(
    doc(db, 'roomCodes', roomCode),
    { includeMetadataChanges: true },
    (snapshot) => {
      const currentVersion = ++version;
      const isAuthoritative = !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites;
      if (!snapshot.exists()) {
        if (isAuthoritative && !missingReported) {
          missingReported = true;
          onMissing?.();
        }
        return;
      }

      missingReported = false;
      resolveRoomLookupData(roomCode, snapshot.data()).then((room) => {
        if (!active || currentVersion !== version) return;
        if (room) onRoom?.(room, { fromCache: snapshot.metadata.fromCache });
        else onError?.(new Error('Room data was not available.'));
      }).catch((error) => {
        if (active && currentVersion === version) onError?.(error);
      });
    },
    (error) => {
      if (active) onError?.(error);
    }
  );

  return () => {
    active = false;
    version += 1;
    unsubscribe();
  };
}

/**
 * Confirms room access before a client publishes room presence.
 * Private rooms require the owner or an existing joinedRooms document.
 */
export async function canUserEnterRoom({ uid, roomCode, room }) {
  if (!uid || !roomCode || !room) return { allowed: false, roomExists: false };
  const accessKey = getRoomAccountAccessKey(uid, roomCode);

  // Cached membership cannot outlive the public room record. Every new RTDB
  // connection must confirm this server-side before it can publish presence.
  const lookupSnapshot = await withNetwork(getDocFromServer(doc(db, 'roomCodes', roomCode)), {
    timeoutMs: READ_WRITE_TIMEOUT_MS,
  });
  if (!lookupSnapshot.exists()) {
    rememberRoomAccountAccess(uid, roomCode, false);
    return { allowed: false, roomExists: false };
  }
  const lookupData = lookupSnapshot.data();
  if (roomAccountAccessCache.has(accessKey) && roomAccountAccessCache.get(accessKey)) {
    return { allowed: true, roomExists: true };
  }

  const isRoomMatch = (candidate) =>
    candidate?.roomCode === roomCode || candidate?.id === roomCode || candidate?.roomId === roomCode;
  const cachedOwnedRooms = getCachedUserRooms(uid);
  const cachedJoinedRooms = getCachedJoinedRooms(uid);
  if (cachedOwnedRooms?.some(isRoomMatch) || cachedJoinedRooms?.some(isRoomMatch)) {
    rememberRoomAccountAccess(uid, roomCode, true);
    return { allowed: true, roomExists: true };
  }

  const ownerUid = lookupData.uid || room.uid || room.ownerUid;
  const roomId = lookupData.roomId || room.roomId || room.id;
  let allowed = false;
  if (ownerUid === uid && roomId) {
    const ownedRef = doc(db, 'users', uid, 'rooms', roomId);
    const ownedSnapshot = await withNetwork(getDocFromServer(ownedRef), {
      timeoutMs: READ_WRITE_TIMEOUT_MS,
    });
    const ownedData = ownedSnapshot.exists() ? ownedSnapshot.data() : null;
    allowed = Boolean(ownedData && (!ownedData.roomCode || ownedData.roomCode === roomCode));
  } else {
    const joinedRef = doc(db, 'users', uid, 'joinedRooms', roomCode);
    const joinedSnapshot = await withNetwork(getDocFromServer(joinedRef), {
      timeoutMs: READ_WRITE_TIMEOUT_MS,
    });
    allowed = joinedSnapshot.exists();
  }

  rememberRoomAccountAccess(uid, roomCode, allowed);
  return { allowed, roomExists: true };
}

/**
 * Fetches all rooms owned by a user from users/{uid}/rooms directly from server.
 * Banners are resolved cleanly for display.
 */
export async function getUserRooms(uid) {
  if (!uid) return [];
  const roomsRef = collection(db, 'users', uid, 'rooms');
  const snapshot = await withNetwork(getDocsFromServer(roomsRef), {
    timeoutMs: READ_WRITE_TIMEOUT_MS,
  });

  const rawRooms = snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
  }));

  const resolvedRooms = await resolveRoomsWithRoomCodeFallback(rawRooms);
  return resolveRoomsWithBanners(resolvedRooms);
}

/**
 * Subscribes to both room collections for a user so the dashboard stays in
 * sync when a room is created, joined, or removed.
 */
export function subscribeToUserRooms(uid, onUpdate, onError) {
  if (!uid) return () => {};

  let ownedRooms = null;
  let joinedRooms = null;
  let ownedFromServer = false;
  let joinedFromServer = false;
  let ownedVersion = 0;
  let joinedVersion = 0;
  const publish = () => {
    if (ownedRooms !== null && joinedRooms !== null && ownedFromServer && joinedFromServer) {
      onUpdate?.({ ownedRooms, joinedRooms });
    }
  };

  const unsubscribeOwned = onSnapshot(
    collection(db, 'users', uid, 'rooms'),
    (snapshot) => {
      const version = ++ownedVersion;
      const fromServer = !snapshot.metadata.fromCache;
      const rawRooms = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      resolveRoomsWithRoomCodeFallback(rawRooms).then((resolvedRooms) => {
        if (version !== ownedVersion) return;
        ownedRooms = resolveRoomsWithBanners(resolvedRooms);
        ownedFromServer = fromServer;
        setCachedUserRooms(uid, ownedRooms);
        publish();
      }).catch((error) => onError?.(error));
    },
    onError
  );

  const unsubscribeJoined = onSnapshot(
    collection(db, 'users', uid, 'joinedRooms'),
    (snapshot) => {
      const version = ++joinedVersion;
      const fromServer = !snapshot.metadata.fromCache;
      const rawRooms = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
        isJoined: true,
      }));
      resolveRoomsWithRoomCodeFallback(rawRooms).then((resolvedRooms) => {
        if (version !== joinedVersion) return;
        joinedRooms = resolveRoomsWithBanners(resolvedRooms);
        joinedFromServer = fromServer;
        setCachedJoinedRooms(uid, joinedRooms);
        publish();
      }).catch((error) => onError?.(error));
    },
    onError
  );

  return () => {
    ownedVersion += 1;
    joinedVersion += 1;
    unsubscribeOwned();
    unsubscribeJoined();
  };
}

/**
 * Watches all room-code records currently represented on a user's dashboard.
 * Firestore's `in` limit is handled with small query chunks; snapshots only mark
 * a record missing after a server-confirmed result.
 */
export function subscribeToRoomRecords(roomCodes, onUpdate, onError) {
  const CHUNK_SIZE = 30;
  const subscriptions = new Map();
  const statuses = new Map();
  let desiredCodes = [];
  let active = true;

  const publish = () => {
    if (!active) return;
    onUpdate?.(Object.fromEntries(desiredCodes.map((code) => [
      code,
      statuses.get(code) || { exists: null, resolved: false },
    ])));
  };

  const updateCodes = (codes = []) => {
    if (!active) return;
    const newCodes = Array.from(new Set(codes.filter((code) => /^[A-Za-z0-9]{10}$/.test(code || '')))).sort();
    const isSameCodes = desiredCodes.length === newCodes.length &&
      desiredCodes.every((code, idx) => code === newCodes[idx]);
    if (isSameCodes && (subscriptions.size > 0 || desiredCodes.length === 0)) return;
    desiredCodes = newCodes;
    const chunks = [];
    for (let index = 0; index < desiredCodes.length; index += CHUNK_SIZE) {
      chunks.push(desiredCodes.slice(index, index + CHUNK_SIZE));
    }
    const desiredKeys = new Set(chunks.map((chunk) => chunk.join('|')));

    subscriptions.forEach((entry, key) => {
      if (desiredKeys.has(key)) return;
      entry.unsubscribe();
      subscriptions.delete(key);
    });
    const retainedCodes = new Set(desiredCodes);
    Array.from(statuses.keys()).forEach((code) => {
      if (!retainedCodes.has(code)) statuses.delete(code);
    });

    chunks.forEach((chunk) => {
      const key = chunk.join('|');
      if (subscriptions.has(key)) return;
      chunk.forEach((code) => {
        if (!statuses.has(code)) statuses.set(code, { exists: null, resolved: false });
      });
      const entry = { unsubscribe: () => {}, codes: chunk };
      subscriptions.set(key, entry);
      entry.unsubscribe = onSnapshot(
        query(collection(db, 'roomCodes'), where(documentId(), 'in', chunk)),
        { includeMetadataChanges: true },
        (snapshot) => {
          if (!active || subscriptions.get(key) !== entry) return;
          const existingCodes = new Set(snapshot.docs.map((document) => document.id));
          const docsByCode = new Map(snapshot.docs.map((document) => [document.id, document.data()]));
          const authoritative = !snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites;
          chunk.forEach((code) => {
            const exists = existingCodes.has(code);
            const docData = docsByCode.get(code);
            const previous = statuses.get(code);
            if (exists) {
              statuses.set(code, {
                exists: true,
                resolved: authoritative || Boolean(previous?.resolved),
                data: docData,
              });
            } else if (authoritative) {
              statuses.set(code, { exists: false, resolved: true, data: null });
            } else if (!previous) {
              statuses.set(code, { exists: null, resolved: false, data: null });
            }
          });
          publish();
        },
        (error) => {
          if (!active || subscriptions.get(key) !== entry) return;
          onError?.(error);
        }
      );
    });
    publish();
  };

  const unsubscribe = () => {
    if (!active) return;
    active = false;
    subscriptions.forEach((entry) => entry.unsubscribe());
    subscriptions.clear();
    statuses.clear();
  };

  updateCodes(roomCodes || []);
  return { update: updateCodes, unsubscribe };
}

/**
 * Joins a room by roomCode using the roomCodes mirror document.
 * Reads roomCodes/<code> from the server for validation, not-found and private checks.
 * Inside guarded transaction: reads original room document only for memberCount check/increment and duplicate check.
 */
export async function joinRoom({ joinerUid, roomCode }) {
  if (!joinerUid) throw new Error('User UID is required.');
  if (!roomCode || typeof roomCode !== 'string' || !/^[A-Za-z0-9]{10}$/.test(roomCode)) {
    throw new Error('Please enter a valid room link.');
  }

  // 1. Confirm the room record from the server. A cached joined or room entry
  // must never allow an old link to reopen a deleted room.
  const lookupRef = doc(db, 'roomCodes', roomCode);
  const lookupSnap = await withNetwork(getDocFromServer(lookupRef), {
    timeoutMs: READ_WRITE_TIMEOUT_MS,
  });
  if (!lookupSnap.exists()) throw new Error('Room not found.');
  const lookupData = lookupSnap.data();
  setCachedRoom(roomCode, lookupData);

  const hasNewFields = lookupData.roomTitle !== undefined || lookupData.ownerName !== undefined;
  const ownerUid = lookupData.uid;
  const roomId = lookupData.roomId;

  if (!ownerUid || !roomId) {
    throw new Error('Invalid room information.');
  }

  // If the signed-in user is the owner, do not join and do not write anything. Just navigate.
  if (ownerUid === joinerUid) {
    return {
      id: roomCode,
      roomId,
      roomCode,
      ownerUid,
      isOwner: true,
      alreadyJoined: true,
    };
  }

  // If the user has already joined this room (check cached joinedRooms first), navigate with 0 writes.
  const cachedJoined = getCachedJoinedRooms(joinerUid) || [];
  if (cachedJoined.some((r) => (r.roomCode || r.id) === roomCode)) {
    return {
      id: roomCode,
      roomId,
      roomCode,
      ownerUid,
      isOwner: false,
      alreadyJoined: true,
    };
  }

  // Pre-validate private room using mirror data: only PUBLIC rooms can be joined with a link
  if (lookupData.visibility === 'private') {
    throw new Error('This room is private and cannot be joined with a link.');
  }

  // 2. Execute guarded transaction on server (single attempt, probeConnection)
  const joinedRef = doc(db, 'users', joinerUid, 'joinedRooms', roomCode);
  const roomRef = doc(db, 'users', ownerUid, 'rooms', roomId);

  const result = await withNetworkWrite(async (guard) => {
    guard.assertActive();

    return await runGuardedTransaction(db, guard, async (tx) => {
      guard.assertActive();

      const [roomSnap, joinedSnap] = await Promise.all([
        tx.get(roomRef),
        tx.get(joinedRef),
      ]);

      if (!roomSnap.exists()) {
        throw new Error('Room not found.');
      }

      const roomData = roomSnap.data();

      // Duplicate check inside transaction: if already joined, abort without writing
      if (joinedSnap.exists()) {
        return {
          id: roomCode,
          roomId,
          roomCode,
          ownerUid,
          isOwner: false,
          alreadyJoined: true,
        };
      }

      // Authoritative private check inside transaction
      if (roomData.visibility === 'private') {
        throw new Error('This room is private and cannot be joined with a link.');
      }

      // Member limit (strict, maxMembers is 10): missing memberCount counts as 1
      const maxMembers = Number(roomData.maxMembers) || 10;
      const currentCount = Number(roomData.memberCount) || 1;

      if (currentCount >= maxMembers) {
        throw new Error('This room is full. It has reached its maximum capacity.');
      }

      guard.assertActive();

      // (a) Increase memberCount on the owner's room document by exactly 1
      tx.update(roomRef, {
        memberCount: currentCount + 1,
      });

      // (b) Create the joinedRooms document (document id = roomCode)
      const appearance = resolveRoomAppearance(lookupData, roomData);
      const joinedData = {
        roomId,
        roomCode,
        ownerUid,
        ownerName: hasNewFields ? (lookupData.ownerName || lookupData.name || '') : (roomData.name || ''),
        ownerUsername: hasNewFields ? (lookupData.ownerUsername || lookupData.username || '') : (roomData.username || ''),
        ownerAvatar: hasNewFields ? (lookupData.ownerAvatar || null) : null,
        roomTitle: hasNewFields ? lookupData.roomTitle : (roomData.roomTitle || roomData.name || ''),
        description: lookupData.description ?? roomData.description ?? '',
        ...appearance,
        admins: hasNewFields
          ? (Array.isArray(lookupData.admins) ? lookupData.admins : [])
          : (Array.isArray(roomData.admins) ? roomData.admins : []),
        maxMembers: 10,
        visibility: hasNewFields ? (lookupData.visibility || 'public') : (roomData.visibility || 'public'),
        createdAt: lookupData.createdAt || roomData.createdAt || serverTimestamp(),
        joinedAt: serverTimestamp(),
      };

      tx.set(joinedRef, joinedData);

      guard.assertActive();

      return {
        id: roomCode,
        ...joinedData,
        roomAvatarResolved: true,
        isJoined: true,
      };
    });
  });

  // After success, update cache (joinedRooms list and room cache)
  addJoinedRoomToCache(joinerUid, result);
  setCachedRoom(roomCode, result);

  return result;
}

/**
 * Fetches all joined rooms for a user from users/{uid}/joinedRooms directly from server.
 */
export async function getJoinedRooms(uid) {
  if (!uid) return [];
  const joinedRef = collection(db, 'users', uid, 'joinedRooms');
  const snapshot = await withNetwork(getDocsFromServer(joinedRef), {
    timeoutMs: READ_WRITE_TIMEOUT_MS,
  });

  const raw = snapshot.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
    isJoined: true,
  }));

  const resolved = resolveRoomsWithBanners(
    await resolveRoomsWithRoomCodeFallback(raw)
  );
  setCachedJoinedRooms(uid, resolved);
  return resolved;
}

/**
 * Removes only the current user's joined-room record.
 */
export async function removeJoinedRoom(uid, roomCode) {
  if (!uid || !roomCode) {
    throw new Error('Room membership is required to remove this room.');
  }

  const joinedDocRef = doc(db, 'users', uid, 'joinedRooms', roomCode);
  await withNetworkWrite(async (guard) => {
    guard.assertActive();
    await deleteDoc(joinedDocRef);
    guard.assertActive();
  });

  removeJoinedRoomFromCache(uid, roomCode);
  rememberRoomAccountAccess(uid, roomCode, false);
}

/**
 * Refreshes a user's joined rooms from each room's roomCodes mirror document (1 read per room).
 * Only writes to joinedRooms doc if a value actually changed.
 */
export async function refreshJoinedRooms(uid, cachedJoinedRooms) {
  if (!uid) return [];
  const currentRooms = cachedJoinedRooms || getCachedJoinedRooms(uid) || [];
  if (currentRooms.length === 0) return [];

  const updatedRooms = [];

  for (const joinedRoom of currentRooms) {
    const roomCode = joinedRoom.roomCode || joinedRoom.id;
    if (!roomCode) {
      updatedRooms.push(joinedRoom);
      continue;
    }

    try {
      const lookupRef = doc(db, 'roomCodes', roomCode);
      const lookupSnap = await withNetwork(getDocFromServer(lookupRef), {
        timeoutMs: READ_WRITE_TIMEOUT_MS,
      });

      if (!lookupSnap.exists()) {
        // Successful server read showing roomCodes/{code} no longer exists:
        // treat room as deleted, cleanup joiner's document & caches
        await cleanupDeletedJoinedRoom(uid, roomCode);
        continue;
      }

      const lookupData = lookupSnap.data();
      const appearance = resolveRoomAppearance(lookupData, joinedRoom);
      const freshData = {
        ownerName: lookupData.ownerName || lookupData.name || joinedRoom.ownerName || '',
        ownerUsername: lookupData.ownerUsername || lookupData.username || joinedRoom.ownerUsername || '',
        ownerAvatar: lookupData.ownerAvatar || joinedRoom.ownerAvatar || null,
        roomTitle: lookupData.roomTitle || joinedRoom.roomTitle || '',
        description: lookupData.description ?? joinedRoom.description ?? '',
        admins: Array.isArray(lookupData.admins) ? lookupData.admins : [],
        visibility: lookupData.visibility || joinedRoom.visibility || 'public',
        // Keep the denormalized avatar copy in sync with the roomCodes mirror,
        // exactly like roomTitle above. Without this the joined copy keeps the
        // avatar that existed when the room was joined.
        roomAvatar: appearance.roomAvatar,
        ...(appearance.roomAvatarUrl ? { roomAvatarUrl: appearance.roomAvatarUrl } : {}),
        ...(appearance.avatarIndex ? { avatarIndex: appearance.avatarIndex } : {}),
      };

      const changes = {};
      for (const [key, val] of Object.entries(freshData)) {
        if (JSON.stringify(joinedRoom[key]) !== JSON.stringify(val)) {
          changes[key] = val;
        }
      }

      if (Object.keys(changes).length > 0) {
        const joinedDocRef = doc(db, 'users', uid, 'joinedRooms', roomCode);
        await withNetworkWrite(async (guard) => {
          guard.assertActive();
          await runGuardedTransaction(db, guard, async (tx) => {
            guard.assertActive();
            tx.update(joinedDocRef, changes);
          });
        });
        const merged = resolveRoomsWithBanners([{
          ...joinedRoom,
          ...changes,
          ...appearance,
          roomAvatarResolved: true,
          isJoined: true,
        }])[0];
        updatedRooms.push(merged);
        setCachedRoom(roomCode, merged);
      } else {
        const merged = resolveRoomsWithBanners([{
          ...joinedRoom,
          ...appearance,
          roomAvatarResolved: true,
          isJoined: true,
        }])[0];
        updatedRooms.push(merged);
        setCachedRoom(roomCode, merged);
      }
    } catch (err) {
      console.warn(`Failed to refresh joined room ${roomCode}:`, err);
      updatedRooms.push(joinedRoom);
    }
  }

  setCachedJoinedRooms(uid, updatedRooms);
  return updatedRooms;
}

/**
 * Adds or removes a UID from the room admin list and its roomCodes mirror.
 */
export async function updateRoomControllers(ownerUid, roomId, roomCode, targetUid, action) {
  if (!ownerUid || !roomId || !targetUid || !['add', 'remove'].includes(action)) return;
  if (targetUid === ownerUid) {
    throw new Error('The room owner cannot be changed as an admin.');
  }
  if (!auth.currentUser || auth.currentUser.uid !== ownerUid) {
    throw new Error('Only the room owner can change room admins.');
  }

  const roomRef = doc(db, 'users', ownerUid, 'rooms', roomId);
  const lookupRef = roomCode ? doc(db, 'roomCodes', roomCode) : null;
  const updateAdmins = action === 'add' ? arrayUnion(targetUid) : arrayRemove(targetUid);

  await withNetworkWrite(async (guard) => {
    guard.assertActive();
    await runGuardedTransaction(db, guard, async (tx) => {
      guard.assertActive();
      let lookupSnap = null;
      if (lookupRef) {
        lookupSnap = await tx.get(lookupRef);
      }
      guard.assertActive();

      tx.update(roomRef, { admins: updateAdmins });

      if (lookupSnap && lookupSnap.exists()) {
        tx.update(lookupRef, { admins: updateAdmins });
      }
    });
  });

  if (roomCode) {
    const cached = getCachedRoom(roomCode);
    if (cached) {
      const currentAdmins = Array.isArray(cached.admins) ? cached.admins : [];
      const admins = action === 'add'
        ? (currentAdmins.includes(targetUid) ? currentAdmins : [...currentAdmins, targetUid])
        : currentAdmins.filter((adminUid) => adminUid !== targetUid);
      setCachedRoom(roomCode, { ...cached, admins });
    }
  }
}

/**
 * Updates visibility of a room in users/{uid}/rooms/{roomId} and mirror roomCodes/{roomCode}.
 */
export async function updateRoomVisibility(uid, roomId, roomCode, newVisibility) {
  if (!uid || !roomId) return;
  const normalized = newVisibility === 'public' ? 'public' : 'private';
  const roomRef = doc(db, 'users', uid, 'rooms', roomId);
  const lookupRef = roomCode ? doc(db, 'roomCodes', roomCode) : null;

  await withNetworkWrite(async (guard) => {
    guard.assertActive();
    await runGuardedTransaction(db, guard, async (tx) => {
      guard.assertActive();
      let lookupSnap = null;
      if (lookupRef) {
        lookupSnap = await tx.get(lookupRef);
      }
      guard.assertActive();

      tx.update(roomRef, { visibility: normalized });

      if (lookupSnap && lookupSnap.exists()) {
        const data = lookupSnap.data();
        if (data && (data.visibility !== undefined || data.roomTitle !== undefined)) {
          tx.update(lookupRef, { visibility: normalized });
        }
      }
    });
  });

  if (roomCode) {
    const cached = getCachedRoom(roomCode);
    if (cached) {
      setCachedRoom(roomCode, { ...cached, visibility: normalized });
    }
  }
}

/**
 * Updates room details for the signed-in owner or an authorized room admin.
 * Atomically updates users/{ownerUid}/rooms/{roomId} and mirror roomCodes/{roomCode}.
 */
export async function updateRoom({
  uid,
  ownerUid = uid,
  roomId,
  roomCode,
  roomTitle,
  description,
  roomAvatarBlob = null,
  roomAvatarUrl = null,
}) {
  if (!uid) throw new Error('User UID is required.');
  if (!ownerUid) throw new Error('Room owner UID is required.');
  if (!roomId) throw new Error('Room ID is required.');
  if (!roomTitle || !roomTitle.trim()) throw new Error('Room name is required.');

  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    throw new Error('You do not have permission to edit this room.');
  }

  const trimmedTitle = roomTitle.trim();

  // Connectivity probe
  await probeConnection();

  // Validate room name uniqueness among this user's rooms (excluding this room)
  await checkRoomNameUnique(ownerUid, trimmedTitle, roomId);

  let customRoomAvatarUrl = roomAvatarUrl
    ? getCustomRoomAvatarUrl({ roomAvatar: true, roomAvatarUrl })
    : null;

  if (!customRoomAvatarUrl && roomAvatarBlob) {
    const uidPrefix = String(ownerUid).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
    const randomId = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    const roomAvatarPublicId = `room-avatar-${uidPrefix}-${randomId}`;

    const uploadedUrl = await uploadAvatarToCloudinary(roomAvatarBlob, {
      publicId: roomAvatarPublicId,
    });
    customRoomAvatarUrl = getCustomRoomAvatarUrl({ roomAvatar: true, roomAvatarUrl: uploadedUrl });
    if (!customRoomAvatarUrl) {
      throw new Error('The room avatar upload did not return a valid image URL. Please try again.');
    }
  }

  const roomRef = doc(db, 'users', ownerUid, 'rooms', roomId);
  const lookupRef = roomCode ? doc(db, 'roomCodes', roomCode) : null;

  const result = await withNetworkWrite(async (guard) => {
    guard.assertActive();

    return await runGuardedTransaction(db, guard, async (tx) => {
      guard.assertActive();
      const roomSnap = await tx.get(roomRef);
      if (!roomSnap.exists()) {
        throw new Error('Room not found or has been deleted.');
      }

      const existingRoom = roomSnap.data();
      const storedOwnerUid = existingRoom.uid || existingRoom.ownerUid || ownerUid;
      if (storedOwnerUid !== ownerUid) {
        throw new Error('You do not have permission to edit this room.');
      }

      let lookupSnap = null;
      if (lookupRef) {
        lookupSnap = await tx.get(lookupRef);
        if (!lookupSnap.exists()) {
          throw new Error('Room not found or has been deleted.');
        }
      }

      guard.assertActive();

      const updates = {
        roomTitle: trimmedTitle,
      };
      if (description !== undefined) {
        updates.description = description;
      }
      if (customRoomAvatarUrl) {
        updates.roomAvatar = true;
        updates.roomAvatarUrl = customRoomAvatarUrl;
      }

      tx.update(roomRef, updates);

      if (lookupRef && lookupSnap && lookupSnap.exists()) {
        tx.update(lookupRef, updates);
      }

      guard.assertActive();

      return {
        ...existingRoom,
        id: roomId,
        roomId,
        roomCode,
        ...updates,
      };
    });
  });

  // Update browser caches directly
  updateRoomInUserCache(ownerUid, result);
  if (roomCode) {
    setCachedRoom(roomCode, result);
  }

  return result;
}

/**
 * Permanently deletes the owner's room record and room-code mirror atomically.
 * Each joiner removes their own joinedRooms document after observing the missing
 * room-code record.
 */
export async function deleteRoom({ uid, roomId, roomCode }) {
  if (!uid || !roomId) {
    throw new Error('Room ownership required to delete.');
  }

  // 1. Connectivity probe
  await probeConnection();

  // Delete the authoritative room records in one guarded transaction.
  const roomRef = doc(db, 'users', uid, 'rooms', roomId);
  const codeRef = roomCode ? doc(db, 'roomCodes', roomCode) : null;

  await withNetworkWrite(async (guard) => {
    guard.assertActive();
    await runGuardedTransaction(db, guard, async (tx) => {
      guard.assertActive();
      const roomSnap = await tx.get(roomRef);
      let codeSnap = null;
      if (codeRef) {
        codeSnap = await tx.get(codeRef);
      }
      guard.assertActive();

      // Delete roomCodes/{code} document
      if (codeRef && codeSnap && codeSnap.exists()) {
        tx.delete(codeRef);
      }
      // Delete owner's room document users/{uid}/rooms/{roomId}
      if (roomSnap.exists()) {
        tx.delete(roomRef);
      }
    });
  });

  // Local storage and cache cleanup
  if (roomCode) {
    await deleteRoomAvatarBlob(roomCode).catch(() => {});
  }
  removeRoomFromCache(uid, roomId, roomCode);
  if (roomCode) {
    removeJoinedRoomFromCache(uid, roomCode);
  }
}

/**
 * Cleans up a joiner's own joinedRooms document in a guarded transaction when the room was deleted.
 */
export async function cleanupDeletedJoinedRoom(uid, roomCode) {
  if (!uid || !roomCode) return;
  try {
    const joinedDocRef = doc(db, 'users', uid, 'joinedRooms', roomCode);
    await withNetworkWrite(async (guard) => {
      guard.assertActive();
      await runGuardedTransaction(db, guard, async (tx) => {
        guard.assertActive();
        const snap = await tx.get(joinedDocRef);
        guard.assertActive();
        if (snap.exists()) {
          tx.delete(joinedDocRef);
        }
      });
    });
  } catch (err) {
    console.warn(`Failed to cleanup deleted joined room ${roomCode}:`, err);
  }

  removeJoinedRoomFromCache(uid, roomCode);
  await deleteRoomAvatarBlob(roomCode).catch(() => {});
}

/**
 * Checks whether roomCodes/{roomCode} is gone on the server with a successful server read.
 * Returns true if the document does NOT exist.
 * Returns false on network errors, timeouts, or if document exists.
 */
export async function checkRoomDeletedOnServer(roomCode) {
  if (!roomCode) return false;
  try {
    const codeRef = doc(db, 'roomCodes', roomCode);
    const snap = await withNetwork(getDocFromServer(codeRef), {
      timeoutMs: READ_WRITE_TIMEOUT_MS,
    });
    return !snap.exists();
  } catch {
    return false;
  }
}


