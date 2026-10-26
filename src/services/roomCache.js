/**
 * Browser storage cache for user rooms and room documents.
 * Ensures minimum Firestore reads (preserving 2,000 read/day quota).
 */

import { isCloudinaryAvatarUrl } from './avatar';

const CACHE_PREFIX = 'hyperbeam_user_rooms_';
const ROOM_DOC_PREFIX = 'hyperbeam_room_doc_';
const LAST_UID_KEY = 'hyperbeam_last_rooms_uid';

export const BANNER_IMAGES = [
  '/assets/images/banner_1.png',
  '/assets/images/banner_2.png',
  '/assets/images/banner_3.png',
];

export const ROOM_AVATAR_COUNT = 5;
export const DEFAULT_ROOM_AVATAR_URL = '/assets/icons/room-avatar.png';

export function normalizeBannerIndex(bannerIndex) {
  const num = Number(bannerIndex);
  return Number.isInteger(num) && num >= 1 && num <= BANNER_IMAGES.length ? num : null;
}

export function normalizeRoomAvatarIndex(avatarIndex) {
  const num = Number(avatarIndex);
  return Number.isInteger(num) && num >= 1 && num <= ROOM_AVATAR_COUNT ? num : null;
}

export function getRoomAvatarUrl(avatarIndex) {
  const num = normalizeRoomAvatarIndex(avatarIndex);
  if (!num) return DEFAULT_ROOM_AVATAR_URL;

  const filename = encodeURIComponent(`room-avatar-(${num}).png`);
  return `/assets/icons/${filename}`;
}

export function getCustomRoomAvatarUrl(room) {
  if (!room?.roomAvatar || !isCloudinaryAvatarUrl(room.roomAvatarUrl)) return null;
  return room.roomAvatarUrl;
}

/**
 * Resolves a room avatar from its own fields first, then an optional lookup.
 * A valid custom URL wins over a random indexed avatar.
 */
export function resolveRoomAvatarData(room, fallbackRoom = null) {
  const candidates = [room, fallbackRoom].filter(Boolean);
  const roomAvatarUrl = candidates
    .map((candidate) => getCustomRoomAvatarUrl(candidate))
    .find(Boolean);
  if (roomAvatarUrl) {
    return { roomAvatar: true, roomAvatarUrl };
  }

  const avatarIndex = candidates
    .map((candidate) => normalizeRoomAvatarIndex(candidate.avatarIndex))
    .find(Boolean);

  return {
    roomAvatar: false,
    ...(avatarIndex ? { avatarIndex } : {}),
  };
}

export function hasRoomAvatarImageData(room) {
  if (room?.roomAvatar) return Boolean(getCustomRoomAvatarUrl(room));
  return Boolean(normalizeRoomAvatarIndex(room?.avatarIndex));
}

/**
 * Picks the first room avatar candidate that has not failed to load.
 */
export function resolveRoomAvatarSource(room, failedSources = []) {
  const customRoomAvatarUrl = getCustomRoomAvatarUrl(room);
  const indexedRoomAvatarUrl = getRoomAvatarUrl(room?.avatarIndex);
  const candidates = [
    customRoomAvatarUrl,
    indexedRoomAvatarUrl !== DEFAULT_ROOM_AVATAR_URL ? indexedRoomAvatarUrl : null,
    DEFAULT_ROOM_AVATAR_URL,
  ].filter(Boolean);
  const failed = new Set(failedSources);

  return candidates.find((candidate) => !failed.has(candidate)) || DEFAULT_ROOM_AVATAR_URL;
}

export function getRoomAvatarKey(room) {
  return `${Boolean(room?.roomAvatar)}|${room?.roomAvatarUrl || ''}|${normalizeRoomAvatarIndex(room?.avatarIndex) || ''}`;
}

/**
 * Returns the banner asset URL for a 1-based bannerIndex.
 */
export function getBannerUrl(bannerIndex) {
  if (BANNER_IMAGES.length === 0) return '';
  const num = Number(bannerIndex) || 1;
  const idx = (((num - 1) % BANNER_IMAGES.length) + BANNER_IMAGES.length) % BANNER_IMAGES.length;
  return BANNER_IMAGES[idx];
}

/**
 * Resolves valid stored indices and display URLs without filling missing bannerIndex values.
 * Existing rooms without bannerIndex use banner 1 for display while retaining a detectable fallback.
 * No write to Firestore is performed for existing rooms.
 */
export function resolveRoomsWithBanners(rooms) {
  if (!Array.isArray(rooms) || rooms.length === 0) return [];

  // Preserve the existing room ordering by creation time.
  const sorted = [...rooms].sort((a, b) => {
    const timeA = a.createdAt?.seconds ? a.createdAt.seconds * 1000 : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
    const timeB = b.createdAt?.seconds ? b.createdAt.seconds * 1000 : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
    return timeA - timeB;
  });

  return sorted.map((room) => {
    const bannerIndex = normalizeBannerIndex(room.bannerIndex);
    const avatarIndex = normalizeRoomAvatarIndex(room.avatarIndex);
    return {
      ...room,
      bannerIndex,
      avatarIndex,
      bannerUrl: getBannerUrl(bannerIndex || 1),
    };
  });
}

/**
 * Retrieves cached rooms array for a user from browser storage (localStorage).
 */
export function getCachedUserRooms(uid) {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? resolveRoomsWithBanners(parsed) : null;
  } catch (err) {
    console.warn('Failed to parse cached user rooms:', err);
    return null;
  }
}

/**
 * Stores rooms array in cache for a user, and caches individual room docs by roomCode.
 */
export function setCachedUserRooms(uid, rooms) {
  if (!uid || !Array.isArray(rooms) || typeof window === 'undefined') return;
  try {
    const resolved = resolveRoomsWithBanners(rooms);
    localStorage.setItem(`${CACHE_PREFIX}${uid}`, JSON.stringify(resolved));
    resolved.forEach((r) => {
      if (r.roomCode) {
        setCachedRoom(r.roomCode, r);
      }
    });
    localStorage.setItem(LAST_UID_KEY, uid);
  } catch (err) {
    console.warn('Failed to cache user rooms:', err);
  }
}

/**
 * Adds a newly created room directly into the user's browser cache.
 * Avoids any Firestore re-read.
 */
export function addRoomToUserCache(uid, newRoom) {
  if (!uid || !newRoom || typeof window === 'undefined') return;
  try {
    const current = getCachedUserRooms(uid) || [];
    const bannerIndex = normalizeBannerIndex(newRoom.bannerIndex) || 1;
    const resolvedRoom = {
      ...newRoom,
      bannerIndex,
      avatarIndex: normalizeRoomAvatarIndex(newRoom.avatarIndex),
      bannerUrl: getBannerUrl(bannerIndex),
    };

    const updated = [
      resolvedRoom,
      ...current.filter((r) => {
        if (resolvedRoom.id && r.id === resolvedRoom.id) return false;
        if (resolvedRoom.roomCode && r.roomCode === resolvedRoom.roomCode) return false;
        return true;
      }),
    ];
    setCachedUserRooms(uid, updated);
  } catch (err) {
    console.warn('Failed to add room to user cache:', err);
  }
}

/**
 * Retrieves a single room document by roomCode from cache.
 */
export function getCachedRoom(roomCode) {
  if (!roomCode || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${ROOM_DOC_PREFIX}${roomCode}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed) {
      const bannerIndex = normalizeBannerIndex(parsed.bannerIndex);
      return {
        ...parsed,
        bannerIndex,
        avatarIndex: normalizeRoomAvatarIndex(parsed.avatarIndex),
        bannerUrl: getBannerUrl(bannerIndex || 1),
      };
    }
    return null;
  } catch (err) {
    console.warn('Failed to parse cached room doc:', err);
    return null;
  }
}

/**
 * Stores a single room document in cache by roomCode.
 */
export function setCachedRoom(roomCode, roomData) {
  if (!roomCode || !roomData || typeof window === 'undefined') return;
  try {
    const bannerIndex = normalizeBannerIndex(roomData.bannerIndex);
    const resolved = {
      ...roomData,
      bannerIndex,
      avatarIndex: normalizeRoomAvatarIndex(roomData.avatarIndex),
      bannerUrl: getBannerUrl(bannerIndex || 1),
    };
    localStorage.setItem(`${ROOM_DOC_PREFIX}${roomCode}`, JSON.stringify(resolved));
  } catch (err) {
    console.warn('Failed to cache room doc:', err);
  }
}

/**
 * Clears room cache for previous uid or on sign-out.
 */
export function clearUserRoomsCache(uid) {
  clearAllUserCache(uid);
}

/**
 * Synchronizes active user cache, purging any previous account's cache when switching.
 */
export function syncActiveUserRoomsCache(currentUid) {
  syncActiveUserCache(currentUid);
}

const USER_CACHE_PREFIX = 'hyperbeam_user_cache_';
const CACHE_VERSION = 1;

/**
 * Retrieves the cached user/settings data for a given uid.
 * Returns null if missing, corrupted, or version mismatch.
 */
export function getUserCache(uid) {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${USER_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== CACHE_VERSION) {
      return null;
    }
    return parsed;
  } catch (err) {
    console.warn('Failed to parse user cache:', err);
    return null;
  }
}

/**
 * Sets user/settings cache data for a given uid with version marker.
 */
export function setUserCache(uid, data) {
  if (!uid || !data || typeof window === 'undefined') return;
  try {
    const payload = {
      version: CACHE_VERSION,
      ...data,
    };
    localStorage.setItem(`${USER_CACHE_PREFIX}${uid}`, JSON.stringify(payload));
  } catch (err) {
    console.warn('Failed to set user cache:', err);
  }
}

/**
 * Updates user/settings cache with partial data (merging top-level keys like account, profile, etc.).
 */
export function updateUserCache(uid, partial) {
  if (!uid || !partial || typeof window === 'undefined') return;
  try {
    const current = getUserCache(uid) || { version: CACHE_VERSION };
    const updated = {
      ...current,
      ...partial,
      version: CACHE_VERSION,
    };
    if (partial.profile && current.profile) {
      updated.profile = { ...current.profile, ...partial.profile };
    }
    if (partial.account && current.account) {
      updated.account = { ...current.account, ...partial.account };
    }
    if (partial.notifications && current.notifications) {
      updated.notifications = { ...current.notifications, ...partial.notifications };
    }
    if (partial.subscription && current.subscription) {
      updated.subscription = { ...current.subscription, ...partial.subscription };
    }
    localStorage.setItem(`${USER_CACHE_PREFIX}${uid}`, JSON.stringify(updated));
  } catch (err) {
    console.warn('Failed to update user cache:', err);
  }
}

/**
 * Removes cached user settings data for a given uid.
 */
const JOINED_CACHE_PREFIX = 'hyperbeam_joined_rooms_';
export const JOINED_ROOMS_FRESHNESS_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Retrieves cached joined rooms array for a user from browser storage (localStorage).
 */
export function getCachedJoinedRooms(uid) {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${JOINED_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const rooms = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.rooms) ? parsed.rooms : null);
    return rooms ? resolveRoomsWithBanners(rooms) : null;
  } catch (err) {
    console.warn('Failed to parse cached joined rooms:', err);
    return null;
  }
}

/**
 * Stores joined rooms array in cache for a user with timestamp.
 */
export function setCachedJoinedRooms(uid, rooms) {
  if (!uid || !Array.isArray(rooms) || typeof window === 'undefined') return;
  try {
    const resolved = resolveRoomsWithBanners(rooms);
    const payload = {
      timestamp: Date.now(),
      rooms: resolved,
    };
    localStorage.setItem(`${JOINED_CACHE_PREFIX}${uid}`, JSON.stringify(payload));
    resolved.forEach((r) => {
      if (r.roomCode) {
        setCachedRoom(r.roomCode, r);
      }
    });
  } catch (err) {
    console.warn('Failed to cache joined rooms:', err);
  }
}

/**
 * Checks if the joined rooms cache is older than the freshness window.
 */
export function isJoinedRoomsCacheStale(uid) {
  if (!uid || typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(`${JOINED_CACHE_PREFIX}${uid}`);
    if (!raw) return true;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.timestamp) return true;
    return Date.now() - parsed.timestamp > JOINED_ROOMS_FRESHNESS_MS;
  } catch {
    return true;
  }
}

/**
 * Adds a newly joined room directly into the user's browser cache.
 */
export function addJoinedRoomToCache(uid, newJoinedRoom) {
  if (!uid || !newJoinedRoom || typeof window === 'undefined') return;
  try {
    const current = getCachedJoinedRooms(uid) || [];
    const bannerIndex = normalizeBannerIndex(newJoinedRoom.bannerIndex) || 1;
    const resolved = {
      ...newJoinedRoom,
      id: newJoinedRoom.roomCode || newJoinedRoom.id,
      bannerIndex,
      avatarIndex: normalizeRoomAvatarIndex(newJoinedRoom.avatarIndex),
      bannerUrl: getBannerUrl(bannerIndex),
      isJoined: true,
    };
    const updated = [
      resolved,
      ...current.filter((r) => (r.roomCode || r.id) !== resolved.id),
    ];
    setCachedJoinedRooms(uid, updated);
    if (resolved.roomCode) {
      setCachedRoom(resolved.roomCode, resolved);
    }
  } catch (err) {
    console.warn('Failed to add joined room to cache:', err);
  }
}

/**
 * Removes cached user settings data for a given uid.
 */
export function removeUserCache(uid) {
  if (!uid || typeof window === 'undefined') return;
  try {
    localStorage.removeItem(`${USER_CACHE_PREFIX}${uid}`);
  } catch (err) {
    console.warn('Failed to remove user cache:', err);
  }
}

/**
 * Clears ALL cached data (rooms + joined rooms + user/settings) for a user on sign-out or account deletion.
 */
export function clearAllUserCache(uid) {
  if (typeof window === 'undefined') return;
  try {
    const targetUid = uid || localStorage.getItem(LAST_UID_KEY);
    if (targetUid) {
      localStorage.removeItem(`${CACHE_PREFIX}${targetUid}`);
      localStorage.removeItem(`${JOINED_CACHE_PREFIX}${targetUid}`);
      localStorage.removeItem(`${USER_CACHE_PREFIX}${targetUid}`);
    }
    localStorage.removeItem(LAST_UID_KEY);
  } catch (err) {
    console.warn('Failed to clear all user cache:', err);
  }
}

/**
 * Synchronizes active user cache across accounts, purging any previous account's rooms and settings.
 */
export function syncActiveUserCache(currentUid) {
  if (!currentUid || typeof window === 'undefined') return;
  try {
    const lastUid = localStorage.getItem(LAST_UID_KEY);
    if (lastUid && lastUid !== currentUid) {
      localStorage.removeItem(`${CACHE_PREFIX}${lastUid}`);
      localStorage.removeItem(`${JOINED_CACHE_PREFIX}${lastUid}`);
      localStorage.removeItem(`${USER_CACHE_PREFIX}${lastUid}`);
    }
    localStorage.setItem(LAST_UID_KEY, currentUid);
  } catch (err) {
    console.warn('Failed to sync active user cache:', err);
  }
}

/**
 * Removes a room from the user's owned rooms cache, joined rooms cache, and room-by-code cache.
 */
export function removeRoomFromCache(uid, roomId, roomCode) {
  if (typeof window === 'undefined') return;
  try {
    if (uid) {
      const current = getCachedUserRooms(uid) || [];
      const updated = current.filter((r) => {
        if (roomId && (r.id === roomId || r.roomId === roomId)) return false;
        if (roomCode && r.roomCode === roomCode) return false;
        return true;
      });
      setCachedUserRooms(uid, updated);

      const joined = getCachedJoinedRooms(uid) || [];
      const updatedJoined = joined.filter((r) => {
        if (roomCode && (r.roomCode === roomCode || r.id === roomCode)) return false;
        if (roomId && (r.id === roomId || r.roomId === roomId)) return false;
        return true;
      });
      setCachedJoinedRooms(uid, updatedJoined);
    }
    if (roomCode) {
      localStorage.removeItem(`${ROOM_DOC_PREFIX}${roomCode}`);
    }
  } catch (err) {
    console.warn('Failed to remove room from cache:', err);
  }
}

/**
 * Removes a joined room from the user's joined rooms cache and room-by-code cache.
 */
export function removeJoinedRoomFromCache(uid, roomCode) {
  if (typeof window === 'undefined') return;
  try {
    if (uid && roomCode) {
      const current = getCachedJoinedRooms(uid) || [];
      const updated = current.filter((r) => r.roomCode !== roomCode && r.id !== roomCode);
      setCachedJoinedRooms(uid, updated);
    }
    if (roomCode) {
      localStorage.removeItem(`${ROOM_DOC_PREFIX}${roomCode}`);
    }
  } catch (err) {
    console.warn('Failed to remove joined room from cache:', err);
  }
}

/**
 * Updates an owned room in the user's browser cache.
 */
export function updateRoomInUserCache(uid, updatedRoom) {
  if (!uid || !updatedRoom || typeof window === 'undefined') return;
  try {
    const current = getCachedUserRooms(uid) || [];
    const targetId = updatedRoom.roomId || updatedRoom.id;
    const targetCode = updatedRoom.roomCode;
    const updated = current.map((r) => {
      const match = (targetId && (r.id === targetId || r.roomId === targetId)) ||
                    (targetCode && r.roomCode === targetCode);
      if (match) {
        return {
          ...r,
          ...updatedRoom,
          roomAvatarResolved: true,
        };
      }
      return r;
    });
    setCachedUserRooms(uid, updated);
    if (targetCode) {
      const cached = getCachedRoom(targetCode);
      if (cached) {
        setCachedRoom(targetCode, { ...cached, ...updatedRoom, roomAvatarResolved: true });
      }
    }
  } catch (err) {
    console.warn('Failed to update room in user cache:', err);
  }
}
