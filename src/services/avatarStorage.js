const DB_NAME = 'hyperbeam_avatar_store';
const DB_VERSION = 1;
const STORE_NAME = 'avatars';

function openAvatarDB() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB not supported'));
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Saves avatar blob for the given user ID to IndexedDB.
 */
export async function saveAvatarBlob(uid, blob) {
  try {
    const db = await openAvatarDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(blob, uid);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error('Failed to save avatar blob to IndexedDB:', err);
    return false;
  }
}

/**
 * Retrieves avatar blob for the given user ID from IndexedDB.
 */
export async function getAvatarBlob(uid) {
  try {
    const db = await openAvatarDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(uid);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error('Failed to read avatar blob from IndexedDB:', err);
    return null;
  }
}

/**
 * Deletes avatar blob for the given user ID from IndexedDB.
 */
export async function deleteAvatarBlob(uid) {
  try {
    const db = await openAvatarDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(uid);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error('Failed to delete avatar blob from IndexedDB:', err);
    return false;
  }
}

/**
 * Saves avatar blob for the given room code to IndexedDB.
 */
export async function saveRoomAvatarBlob(roomCode, blob) {
  if (!roomCode || !blob) return false;
  return await saveAvatarBlob(`room_${roomCode}`, blob);
}

/**
 * Retrieves avatar blob for the given room code from IndexedDB.
 */
export async function getRoomAvatarBlob(roomCode) {
  if (!roomCode) return null;
  return await getAvatarBlob(`room_${roomCode}`);
}

/**
 * Deletes avatar blob for the given room code from IndexedDB.
 */
export async function deleteRoomAvatarBlob(roomCode) {
  if (!roomCode) return false;
  return await deleteAvatarBlob(`room_${roomCode}`);
}
