import {
  doc,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore'
import { db } from './firebase'
import {
  READ_WRITE_TIMEOUT_MS,
  isNetworkError,
  runGuardedTransaction,
  withNetworkWrite,
} from './networkUtils'
import {
  clearPendingProfileFanout,
  getFriendsCache,
  getPendingProfileFanout,
  setPendingProfileFanout,
} from './friendsCache'
import { DEFAULT_AVATAR_URL, resolveAvatarSource } from './avatar'

const DEFAULT_AVATAR = DEFAULT_AVATAR_URL
const PROFILE_FANOUT_BATCH_SIZE = 400
const PROFILE_CARD_FIELDS = ['username', 'name', 'avatar']
const profileFanoutInFlight = new Map()

function userRef(uid, collectionName, documentId) {
  return doc(db, 'users', uid, collectionName, documentId)
}

function throwMessage(message) {
  throw new Error(message)
}

async function friendTransaction(run) {
  return withNetworkWrite(
    (guard) => runGuardedTransaction(db, guard, (tx) => run(tx, guard)),
    { timeoutMs: READ_WRITE_TIMEOUT_MS }
  )
}

function senderCard({ uid, username, displayName, profile, user }) {
  return {
    uid,
    username: username?.trim() || '',
    name: profile?.displayName || displayName || username?.split('#')[0] || 'User',
    avatar: profile?.photoURL || user?.photoURL || DEFAULT_AVATAR,
  }
}

export async function sendFriendRequest({ uid, enteredUsername, sender }) {
  const username = (enteredUsername || '').trim()
  if (!/^.+#\d{4}$/.test(username)) {
    throwMessage('Enter a username in Name#1234 format.')
  }
  if (!sender?.username || !sender?.name || !sender?.avatar) {
    throwMessage('Your profile is still loading. Please try again.')
  }

  const indexRef = doc(db, 'usernames', username.toLowerCase())
  const outgoing = await friendTransaction(async (tx, guard) => {
    const currentIndex = await tx.get(indexRef)
    if (!currentIndex.exists() || !currentIndex.data()?.uid) throwMessage('User not found.')

    const receiverUid = currentIndex.data().uid
    if (receiverUid === uid) throwMessage("You can't send a friend request to yourself.")

    const senderFriendRef = userRef(uid, 'friends', receiverUid)
    const outgoingRef = userRef(uid, 'sentRequests', receiverUid)
    const receiverIncomingRef = userRef(receiverUid, 'requests', uid)
    const senderIncomingRef = userRef(uid, 'requests', receiverUid)

    const [senderFriend, currentOutgoing, senderIncoming] = await Promise.all([
      tx.get(senderFriendRef),
      tx.get(outgoingRef),
      tx.get(senderIncomingRef),
    ])
    guard.assertActive()

    if (senderFriend.exists()) throwMessage('You are already friends with this user.')
    if (senderIncoming.exists()) throwMessage('This user has already sent you a request. Check your Pending tab.')
    if (currentOutgoing.exists() && currentOutgoing.data()?.status !== 'rejected') {
      throwMessage('You already have a pending request to this user.')
    }
    const target = currentIndex.data()
    const toUsername = target.username || username
    const toName = target.publicName || toUsername.split('#')[0] || 'User'
    const toAvatar = resolveAvatarSource(target.photoURL)
    const createdAt = serverTimestamp()

    const sentRequest = {
      toUsername,
      toName,
      toAvatar,
      createdAt,
      status: 'pending',
    }
    tx.set(outgoingRef, sentRequest)
    tx.set(receiverIncomingRef, {
      fromUsername: sender.username,
      fromName: sender.name,
      fromAvatar: sender.avatar,
      createdAt,
    })

    return { id: receiverUid, ...sentRequest, createdAt: null }
  })

  return { outgoing }
}

export async function acceptFriendRequest(uid, senderUid) {
  const incomingRef = userRef(uid, 'requests', senderUid)
  const outgoingRef = userRef(senderUid, 'sentRequests', uid)
  const receiverFriendRef = userRef(uid, 'friends', senderUid)
  const senderFriendRef = userRef(senderUid, 'friends', uid)

  return friendTransaction(async (tx, guard) => {
    const [incomingSnap, outgoingSnap, receiverFriendSnap] = await Promise.all([
      tx.get(incomingRef),
      tx.get(outgoingRef),
      tx.get(receiverFriendRef),
    ])
    guard.assertActive()

    if (!incomingSnap.exists() || !outgoingSnap.exists() || outgoingSnap.data()?.status !== 'pending') {
      throwMessage('This friend request is no longer available.')
    }
    if (receiverFriendSnap.exists()) {
      throwMessage('This user is already in your friends list.')
    }

    const incoming = incomingSnap.data()
    const outgoing = outgoingSnap.data()
    const since = serverTimestamp()
    const friend = {
      friendUsername: incoming.fromUsername,
      friendName: incoming.fromName,
      friendAvatar: incoming.fromAvatar,
      since,
    }

    tx.set(receiverFriendRef, friend)
    tx.set(senderFriendRef, {
      friendUsername: outgoing.toUsername,
      friendName: outgoing.toName,
      friendAvatar: outgoing.toAvatar,
      since,
    })
    tx.delete(incomingRef)
    tx.delete(outgoingRef)

    return { id: senderUid, ...friend, since: null }
  })
}

export async function rejectFriendRequest(uid, senderUid) {
  const incomingRef = userRef(uid, 'requests', senderUid)
  const outgoingRef = userRef(senderUid, 'sentRequests', uid)

  await friendTransaction(async (tx, guard) => {
    const incomingSnap = await tx.get(incomingRef)
    guard.assertActive()
    if (!incomingSnap.exists()) {
      throwMessage('This friend request is no longer available.')
    }
    tx.delete(incomingRef)
    tx.update(outgoingRef, { status: 'rejected' })
  })
}

export async function cancelFriendRequest(uid, receiverUid) {
  const outgoingRef = userRef(uid, 'sentRequests', receiverUid)
  const incomingRef = userRef(receiverUid, 'requests', uid)

  await friendTransaction(async (tx, guard) => {
    const outgoingSnap = await tx.get(outgoingRef)
    guard.assertActive()
    if (!outgoingSnap.exists() || outgoingSnap.data()?.status !== 'pending') {
      throwMessage('This friend request is no longer available.')
    }
    tx.delete(outgoingRef)
    tx.delete(incomingRef)
  })
}

export async function dismissRejectedRequest(uid, receiverUid) {
  const outgoingRef = userRef(uid, 'sentRequests', receiverUid)

  await friendTransaction(async (tx, guard) => {
    const outgoingSnap = await tx.get(outgoingRef)
    guard.assertActive()
    if (!outgoingSnap.exists() || outgoingSnap.data()?.status !== 'rejected') {
      throwMessage('This rejected request is no longer available.')
    }
    tx.delete(outgoingRef)
  })
}

export async function removeFriend(uid, friendUid) {
  const currentFriendRef = userRef(uid, 'friends', friendUid)
  const otherFriendRef = userRef(friendUid, 'friends', uid)

  await friendTransaction(async (tx, guard) => {
    const currentFriend = await tx.get(currentFriendRef)
    guard.assertActive()
    if (!currentFriend.exists()) throwMessage('This friend is no longer in your list.')
    tx.delete(currentFriendRef)
    tx.delete(otherFriendRef)
  })
}

export function createCurrentUserFriendCard({ uid, username, displayName, profile, user }) {
  return senderCard({ uid, username, displayName, profile, user })
}

function changedProfileFields(previousCard, nextCard) {
  if (!previousCard || !nextCard) return []
  return PROFILE_CARD_FIELDS.filter((field) => previousCard[field] !== nextCard[field])
}

function profileFanoutOperations(uid, profile, fields, cache) {
  const operations = []
  const changed = new Set(fields)
  const add = (targetUid, collectionName, documentId, prefix) => {
    if (!targetUid || !documentId) return
    const patch = {}
    if (changed.has('username')) patch[`${prefix}Username`] = profile.username
    if (changed.has('name')) patch[`${prefix}Name`] = profile.name
    if (changed.has('avatar')) patch[`${prefix}Avatar`] = profile.avatar
    if (Object.keys(patch).length > 0) {
      operations.push({ ref: userRef(targetUid, collectionName, documentId), patch })
    }
  }

  // Requests I sent: the receiver stores my sender card in requests/{myUid}.
  cache.outgoing.forEach((request) => add(request.id, 'requests', uid, 'from'))
  // Requests I received: the sender stores my receiver card in sentRequests/{myUid}.
  cache.incoming.forEach((request) => add(request.id, 'sentRequests', uid, 'to'))
  // Friends store a copy of my card in their friends collection.
  cache.friends.forEach((friend) => add(friend.id, 'friends', uid, 'friend'))

  return operations
}

async function commitProfileFanoutChunk(chunk, guard) {
  const batch = writeBatch(db)
  chunk.forEach(({ ref, patch }) => batch.update(ref, patch))
  guard.assertActive()

  try {
    await batch.commit()
    guard.assertActive()
  } catch (err) {
    if (err?.code !== 'not-found') throw err

    // A related request/friend may have been removed while this profile save
    // was in flight. Retry separately so missing documents are skipped.
    for (const { ref, patch } of chunk) {
      guard.assertActive()
      try {
        await updateDoc(ref, patch)
        guard.assertActive()
      } catch (individualError) {
        if (individualError?.code === 'not-found') continue
        throw individualError
      }
    }
  }
}

async function runPendingProfileFanout(uid, pending) {
  const cache = getFriendsCache(uid)
  if (!cache) return false

  const operations = profileFanoutOperations(uid, pending.profile, pending.fields, cache)
  if (operations.length === 0) {
    const latest = getPendingProfileFanout(uid)
    if (latest?.revision === pending.revision) clearPendingProfileFanout(uid)
    return true
  }

  try {
    await withNetworkWrite(async (guard) => {
      for (let start = 0; start < operations.length; start += PROFILE_FANOUT_BATCH_SIZE) {
        await commitProfileFanoutChunk(
          operations.slice(start, start + PROFILE_FANOUT_BATCH_SIZE),
          guard
        )
      }
    }, { timeoutMs: READ_WRITE_TIMEOUT_MS })

    const latest = getPendingProfileFanout(uid)
    if (latest?.revision === pending.revision) {
      clearPendingProfileFanout(uid)
    } else if (latest) {
      // A newer profile edit arrived while this fan-out was running.
      await runPendingProfileFanout(uid, latest)
    }
    return true
  } catch (err) {
    // The marker is intentionally retained for a login/reconnect retry.
    if (!isNetworkError(err)) {
      console.warn('Friend profile sync will retry later:', err)
    }
    return false
  }
}

function runProfileFanoutOnce(uid, pending) {
  const current = profileFanoutInFlight.get(uid)
  if (current) return current

  const run = runPendingProfileFanout(uid, pending).finally(() => {
    if (profileFanoutInFlight.get(uid) === run) profileFanoutInFlight.delete(uid)
  })
  profileFanoutInFlight.set(uid, run)
  return run
}

/**
 * Starts a background sync of this user's changed public profile card into
 * other users' request/friend copies, using only this user's Friends cache.
 */
export function fanoutFriendProfileChange(uid, previousCard, nextCard) {
  const fields = changedProfileFields(previousCard, nextCard)
  if (!uid || fields.length === 0) return Promise.resolve(false)

  const existing = getPendingProfileFanout(uid)
  const pending = {
    profile: {
      username: nextCard.username,
      name: nextCard.name,
      avatar: nextCard.avatar,
    },
    fields: [...new Set([...(existing?.fields || []), ...fields])],
    revision: (existing?.revision || 0) + 1,
  }
  setPendingProfileFanout(uid, pending)
  return runProfileFanoutOnce(uid, pending)
}

/** Retries only when a UID-scoped pending marker was persisted. */
export function retryPendingFriendProfileFanout(uid) {
  const pending = getPendingProfileFanout(uid)
  if (!pending?.profile || !Array.isArray(pending.fields) || pending.fields.length === 0) {
    return Promise.resolve(false)
  }
  return runProfileFanoutOnce(uid, pending)
}
