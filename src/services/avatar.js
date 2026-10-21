export const DEFAULT_AVATAR_URL = '/assets/design/dprofile.svg';
export const LEGACY_DEFAULT_AVATAR_URL = '/assets/icons/avatar-mute-shadow.png';
export const MAX_AVATAR_BYTES = 2_097_152;
export const ALLOWED_AVATAR_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

function parseUrl(value) {
  if (typeof value !== 'string' || !value) return null;
  try {
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://watchparty.local';
    return new URL(value, baseUrl);
  } catch {
    return null;
  }
}

export function isCloudinaryAvatarUrl(value) {
  const url = parseUrl(value);
  return Boolean(
    url &&
    url.protocol === 'https:' &&
    url.hostname === 'res.cloudinary.com' &&
    url.pathname.includes('/image/upload/')
  );
}

export function isGoogleAvatarUrl(value) {
  const url = parseUrl(value);
  if (!url || url.protocol !== 'https:') return false;
  return url.hostname === 'google.com' || url.hostname.endsWith('.google.com') ||
    url.hostname === 'googleusercontent.com' || url.hostname.endsWith('.googleusercontent.com');
}

export function normalizeAvatarMode(mode, photoURL) {
  if (mode === 'removed') return 'removed';
  if (mode === 'custom' && isCloudinaryAvatarUrl(photoURL)) return 'custom';
  return 'google';
}

export function resolveUserAvatar({ avatarMode, photoURL, googlePhotoURL }) {
  const mode = normalizeAvatarMode(avatarMode, photoURL);
  if (mode === 'removed') return DEFAULT_AVATAR_URL;
  if (mode === 'custom') return photoURL;

  if (typeof googlePhotoURL === 'string' && googlePhotoURL) return googlePhotoURL;
  if (isGoogleAvatarUrl(photoURL)) return photoURL;
  return DEFAULT_AVATAR_URL;
}

export function resolveAvatarSource(value) {
  if (value && typeof value === 'object') {
    if (value.mode === 'removed') return DEFAULT_AVATAR_URL;
    value = value.photoURL || value.avatar || null;
  }

  if (typeof value !== 'string' || !value) {
    return DEFAULT_AVATAR_URL;
  }
  const parsed = parseUrl(value);
  if (value.split('?')[0] === LEGACY_DEFAULT_AVATAR_URL || parsed?.pathname === LEGACY_DEFAULT_AVATAR_URL) {
    return DEFAULT_AVATAR_URL;
  }
  return value;
}

export function getAvatarDisplayUrl(value, renderedWidth) {
  const source = resolveAvatarSource(value);
  if (!isCloudinaryAvatarUrl(source)) return source;

  const url = parseUrl(source);
  const width = Math.max(1, Math.ceil(Number(renderedWidth || 0) * 2));
  const marker = '/image/upload/';
  const markerIndex = url.pathname.indexOf(marker);
  if (markerIndex < 0) return source;

  const pathAfterUpload = url.pathname.slice(markerIndex + marker.length);
  const firstPathPart = pathAfterUpload.split('/')[0];
  const alreadyHasTransformations = /^(?:f_|q_|c_|g_|w_|h_).*,/.test(firstPathPart);
  const publicIdPath = alreadyHasTransformations
    ? pathAfterUpload.slice(firstPathPart.length + 1)
    : pathAfterUpload;
  const transformations = `f_auto,q_auto,c_fill,g_face,w_${width},h_${width}`;
  url.pathname = `${url.pathname.slice(0, markerIndex + marker.length)}${transformations}/${publicIdPath}`;
  return url.toString();
}

export function validateAvatarFile(file) {
  if (!file || !ALLOWED_AVATAR_TYPES.has(file.type)) {
    throw new Error('Choose a JPG, JPEG, PNG, or WebP image no larger than 2 MB.');
  }
  if (file.size > MAX_AVATAR_BYTES) {
    throw new Error('Choose a JPG, JPEG, PNG, or WebP image no larger than 2 MB.');
  }
}
