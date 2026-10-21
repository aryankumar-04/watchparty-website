import { NetworkError, READ_WRITE_TIMEOUT_MS } from './networkUtils';
import { validateAvatarFile } from './avatar';

export async function uploadAvatarToCloudinary(blob, { publicId } = {}) {
  validateAvatarFile(blob);

  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;
  if (!cloudName || !uploadPreset) {
    throw new Error('Avatar uploads are not configured. Please try again later.');
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NetworkError('offline');
  }

  const controller = new AbortController();
  const formData = new FormData();
  formData.append('file', blob, 'avatar.png');
  formData.append('upload_preset', uploadPreset);
  if (typeof publicId === 'string' && publicId.trim()) {
    formData.append('public_id', publicId.trim());
  }

  let timedOut = false;
  let wentOffline = false;
  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, READ_WRITE_TIMEOUT_MS);
  const handleOffline = () => {
    wentOffline = true;
    controller.abort();
  };
  if (typeof window !== 'undefined') window.addEventListener('offline', handleOffline);

  try {
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      }
    );

    if (!response.ok) {
      throw new Error('Cloudinary rejected the image. Please choose another image and try again.');
    }

    const result = await response.json();
    if (typeof result?.secure_url !== 'string' || !result.secure_url) {
      throw new Error('The avatar upload did not return an image URL. Please try again.');
    }
    return result.secure_url;
  } catch (error) {
    if (wentOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      throw new NetworkError('offline', error);
    }
    if (timedOut || error?.name === 'AbortError') {
      throw new NetworkError('timeout', error);
    }
    if (error instanceof TypeError) {
      throw new NetworkError('timeout', error);
    }
    throw error;
  } finally {
    clearTimeout(timerId);
    if (typeof window !== 'undefined') window.removeEventListener('offline', handleOffline);
  }
}
