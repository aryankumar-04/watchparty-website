/**
 * Network Utilities for Offline and Slow Connection Handling
 * Provides timeout wrappers, offline checks, error normalization, real connectivity probing,
 * guarded single-attempt transactions, and server-synchronization helpers.
 */

import { runTransaction, getDocFromServer } from 'firebase/firestore';

export const READ_WRITE_TIMEOUT_MS = 10000; // 10 seconds for Firestore reads/writes
export const AUTH_TIMEOUT_MS = 15000;       // 15 seconds for Firebase Auth calls
export const PROBE_TIMEOUT_MS = 3000;       // 3 seconds for connectivity probe

export class NetworkError extends Error {
  constructor(kind, originalError = null) {
    const message = getNetworkMessage(kind);
    super(message);
    this.name = 'NetworkError';
    this.kind = kind; // 'offline' | 'timeout'
    this.code = kind === 'offline' ? 'network/offline' : 'network/timeout';
    this.originalError = originalError;
  }
}

/**
 * Returns true if the error is a recognized network connectivity failure.
 */
export function isNetworkError(err) {
  if (!err) return false;
  if (err instanceof NetworkError || err.name === 'NetworkError') return true;
  if (err.kind === 'offline' || err.kind === 'timeout') return true;

  const code = err.code || '';
  const msg = String(err.message || '').toLowerCase();

  return (
    code === 'network/offline' ||
    code === 'network/timeout' ||
    code === 'auth/network-request-failed' ||
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code.includes('offline') ||
    code.includes('unavailable') ||
    msg.includes('network error') ||
    msg.includes('client is offline') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('the device is offline') ||
    msg.includes('deadline exceeded')
  );
}

/**
 * Maps an error or kind to standard user-facing messages.
 */
export function getNetworkMessage(errOrKind) {
  const isOffline =
    errOrKind === 'offline' ||
    (typeof errOrKind === 'object' && errOrKind !== null && (
      errOrKind.kind === 'offline' ||
      errOrKind.code === 'network/offline' ||
      errOrKind.code === 'auth/network-request-failed' ||
      String(errOrKind.message || '').toLowerCase().includes('client is offline') ||
      (typeof navigator !== 'undefined' && navigator.onLine === false)
    ));

  if (isOffline) {
    return 'No internet connection. Please check your network and try again.';
  }

  return 'Slow connection. The request was cancelled. Please try again.';
}

/**
 * Normalizes an unknown error into a NetworkError if it matches network failure signatures.
 */
export function normalizeNetworkError(err) {
  if (err instanceof NetworkError) return err;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new NetworkError('offline', err);
  }

  const code = err?.code || '';
  const msg = String(err?.message || '').toLowerCase();

  if (
    code === 'auth/network-request-failed' ||
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('failed to get document because the client is offline')
  ) {
    return new NetworkError('offline', err);
  }

  if (code === 'deadline-exceeded' || msg.includes('deadline exceeded')) {
    return new NetworkError('timeout', err);
  }

  return err;
}

/**
 * Real connectivity probe: a lightweight fetch to https://firestore.googleapis.com/
 * Rejects with NetworkError('offline') on failure or timeout.
 */
export async function probeConnection({ timeoutMs = PROBE_TIMEOUT_MS } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NetworkError('offline');
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timerId = null;

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      if (controller) controller.abort();
      reject(new NetworkError('offline'));
    }, timeoutMs);
  });

  try {
    const fetchPromise = fetch('https://firestore.googleapis.com/', {
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller?.signal,
    });
    await Promise.race([fetchPromise, timeoutPromise]);
  } catch (err) {
    throw new NetworkError('offline', err);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

/**
 * Wraps a read promise or asynchronous function with:
 * 1. Immediate rejection if navigator.onLine is false.
 * 2. Promise.race timeout rejection with NetworkError('timeout').
 * 3. Error transformation for Firebase offline/unavailable error codes.
 * Reads are harmless and do not mutate state.
 */
export async function withNetwork(promiseOrFn, { timeoutMs = READ_WRITE_TIMEOUT_MS } = {}) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NetworkError('offline');
  }

  let timerId = null;

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      reject(new NetworkError('timeout'));
    }, timeoutMs);
  });

  try {
    const actionPromise = typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn;
    const result = await Promise.race([actionPromise, timeoutPromise]);
    return result;
  } catch (err) {
    throw normalizeNetworkError(err);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

/**
 * Cancellation-safe wrapper for WRITES.
 * Provides a guard object: { cancelled: false, assertActive() }.
 * Sets guard.cancelled = true BEFORE rejecting on timeout, error, or offline event.
 * Probes connection before starting.
 */
export async function withNetworkWrite(fn, { timeoutMs = READ_WRITE_TIMEOUT_MS } = {}) {
  // 1. Initial offline and connectivity probe checks
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new NetworkError('offline');
  }

  await probeConnection();

  const guard = {
    cancelled: false,
    assertActive() {
      if (this.cancelled || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        throw new NetworkError('offline');
      }
    },
  };

  let timerId = null;
  const handleOffline = () => {
    guard.cancelled = true;
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('offline', handleOffline);
  }

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      guard.cancelled = true;
      reject(new NetworkError('timeout'));
    }, timeoutMs);
  });

  try {
    const actionPromise = fn(guard);
    const result = await Promise.race([actionPromise, timeoutPromise]);
    guard.assertActive();
    return result;
  } catch (err) {
    guard.cancelled = true;
    throw normalizeNetworkError(err);
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('offline', handleOffline);
    }
  }
}

/**
 * Executes a single-attempt, cancel-safe Firestore transaction.
 * Always sets { maxAttempts: 1 } so the SDK never keeps retrying in the background.
 * Checks guard.assertActive() before reads, before writes, and before returning.
 */
export async function runGuardedTransaction(db, guard, updateFn) {
  if (guard) guard.assertActive();

  return await runTransaction(
    db,
    async (tx) => {
      if (guard) guard.assertActive();

      const guardedTx = {
        get: async (ref) => {
          if (guard) guard.assertActive();
          return await tx.get(ref);
        },
        set: (ref, data, options) => {
          if (guard) guard.assertActive();
          return options ? tx.set(ref, data, options) : tx.set(ref, data);
        },
        update: (ref, ...args) => {
          if (guard) guard.assertActive();
          return tx.update(ref, ...args);
        },
        delete: (ref) => {
          if (guard) guard.assertActive();
          return tx.delete(ref);
        },
      };

      const result = await updateFn(guardedTx);
      if (guard) guard.assertActive();
      return result;
    },
    { maxAttempts: 1 }
  );
}

/**
 * Helper to re-read given DocumentReferences directly from the server.
 * Used to reconcile state after ambiguous failures or upon network reconnect.
 */
export async function syncFromServer(refs) {
  const refArray = Array.isArray(refs) ? refs : [refs];
  const results = await Promise.all(
    refArray.map(async (ref) => {
      try {
        return await withNetwork(getDocFromServer(ref), { timeoutMs: 5000 });
      } catch {
        return null;
      }
    })
  );
  return Array.isArray(refs) ? results : results[0];
}

