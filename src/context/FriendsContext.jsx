import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { collection, getDocsFromServer, onSnapshot } from 'firebase/firestore'
import { useAuth } from './AuthContext'
import { db } from '../services/firebase'
import { withNetwork, READ_WRITE_TIMEOUT_MS } from '../services/networkUtils'
import { clearFriendsCache, getFriendsCache, setFriendsCache } from '../services/friendsCache'
import {
  acceptFriendRequest,
  cancelFriendRequest,
  dismissRejectedRequest,
  rejectFriendRequest,
  removeFriend,
  retryPendingFriendProfileFanout,
  sendFriendRequest,
} from '../services/friendsService'

const FriendsContext = createContext(null)
const EMPTY_FRIEND_DATA = { incoming: [], outgoing: [], friends: [] }

function documentsFromSnapshot(snapshot) {
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }))
}

export function FriendsProvider({ children }) {
  const { user, loading: authLoading } = useAuth()
  const [friendData, setFriendData] = useState(EMPTY_FRIEND_DATA)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [listenerError, setListenerError] = useState(null)
  const activeUidRef = useRef(null)
  const friendDataRef = useRef(EMPTY_FRIEND_DATA)

  useEffect(() => {
    if (authLoading) return undefined

    const uid = user?.uid || null
    const priorUid = activeUidRef.current
    if (priorUid && priorUid !== uid) clearFriendsCache(priorUid)
    activeUidRef.current = uid

    if (!uid) {
      friendDataRef.current = EMPTY_FRIEND_DATA
      setFriendData(EMPTY_FRIEND_DATA)
      setLoading(false)
      setListenerError(null)
      return undefined
    }

    let active = true
    const cached = getFriendsCache(uid)
    const hadCachedData = Boolean(cached)
    const cache = cached || EMPTY_FRIEND_DATA
    friendDataRef.current = { ...cache }
    setFriendData(cache)
    setLoading(!cached)
    setListenerError(null)

    const refs = {
      incoming: collection(db, 'users', uid, 'requests'),
      outgoing: collection(db, 'users', uid, 'sentRequests'),
      friends: collection(db, 'users', uid, 'friends'),
    }
    const serverSnapshots = new Set()
    let attemptedPendingFanout = false

    const acceptSnapshot = (key, snapshot) => {
      if (!active) return

      // Keep the browser cache visible until the server provides the initial
      // snapshot. This avoids replacing a warm cache with an empty local view.
      if (snapshot.metadata.fromCache && hadCachedData && !serverSnapshots.has(key)) return

      friendDataRef.current = {
        ...friendDataRef.current,
        [key]: documentsFromSnapshot(snapshot),
      }
      if (!snapshot.metadata.fromCache) serverSnapshots.add(key)
      setFriendsCache(uid, friendDataRef.current)
      setFriendData({ ...friendDataRef.current })
      setLoading(serverSnapshots.size < 3)
      setListenerError(null)
      if (serverSnapshots.size === 3 && !attemptedPendingFanout) {
        attemptedPendingFanout = true
        void retryPendingFriendProfileFanout(uid).catch(() => {})
      }
    }

    const failListener = (err) => {
      if (!active) return
      setListenerError(err)
      setLoading(false)
    }

    const unsubscribers = [
      onSnapshot(refs.incoming, (snapshot) => acceptSnapshot('incoming', snapshot), failListener),
      onSnapshot(refs.outgoing, (snapshot) => acceptSnapshot('outgoing', snapshot), failListener),
      onSnapshot(refs.friends, (snapshot) => acceptSnapshot('friends', snapshot), failListener),
    ]

    return () => {
      active = false
      unsubscribers.forEach((unsubscribe) => unsubscribe())
    }
  }, [authLoading, user?.uid])

  const applyLocalData = useCallback((uid, updater) => {
    if (!uid || uid !== activeUidRef.current) return
    const updated = updater(friendDataRef.current)
    friendDataRef.current = updated
    setFriendsCache(uid, updated)
    setFriendData(updated)
  }, [])

  const sendRequest = useCallback(async (enteredUsername, sender) => {
    const uid = user?.uid
    if (!uid) throw new Error('You must be signed in to send a friend request.')
    const result = await sendFriendRequest({ uid, enteredUsername, sender })
    applyLocalData(uid, (current) => ({
      ...current,
      outgoing: [result.outgoing, ...current.outgoing.filter((item) => item.id !== result.outgoing.id)],
    }))
    return result
  }, [applyLocalData, user?.uid])

  const acceptRequest = useCallback(async (senderUid) => {
    const uid = user?.uid
    if (!uid) throw new Error('You must be signed in to accept a friend request.')
    const friend = await acceptFriendRequest(uid, senderUid)
    applyLocalData(uid, (current) => ({
      ...current,
      incoming: current.incoming.filter((item) => item.id !== senderUid),
      friends: [
        { ...friend, since: current.friends.find((item) => item.id === senderUid)?.since ?? friend.since },
        ...current.friends.filter((item) => item.id !== senderUid),
      ],
    }))
  }, [applyLocalData, user?.uid])

  const rejectRequest = useCallback(async (senderUid) => {
    const uid = user?.uid
    if (!uid) throw new Error('You must be signed in to reject a friend request.')
    await rejectFriendRequest(uid, senderUid)
    applyLocalData(uid, (current) => ({
      ...current,
      incoming: current.incoming.filter((item) => item.id !== senderUid),
    }))
  }, [applyLocalData, user?.uid])

  const cancelRequest = useCallback(async (receiverUid) => {
    const uid = user?.uid
    if (!uid) throw new Error('You must be signed in to cancel a friend request.')
    await cancelFriendRequest(uid, receiverUid)
    applyLocalData(uid, (current) => ({
      ...current,
      outgoing: current.outgoing.filter((item) => item.id !== receiverUid),
    }))
  }, [applyLocalData, user?.uid])

  const dismissRejected = useCallback(async (receiverUid) => {
    const uid = user?.uid
    if (!uid) throw new Error('You must be signed in to dismiss a friend request.')
    await dismissRejectedRequest(uid, receiverUid)
    applyLocalData(uid, (current) => ({
      ...current,
      outgoing: current.outgoing.filter((item) => item.id !== receiverUid),
    }))
  }, [applyLocalData, user?.uid])

  const removeFriendFromList = useCallback(async (friendUid) => {
    const uid = user?.uid
    if (!uid) throw new Error('You must be signed in to remove a friend.')
    await removeFriend(uid, friendUid)
    applyLocalData(uid, (current) => ({
      ...current,
      friends: current.friends.filter((item) => item.id !== friendUid),
    }))
  }, [applyLocalData, user?.uid])

  const refresh = useCallback(async () => {
    const uid = user?.uid
    if (!uid) return
    setRefreshing(true)
    try {
      const [incoming, outgoing, friends] = await Promise.all([
        withNetwork(getDocsFromServer(collection(db, 'users', uid, 'requests')), { timeoutMs: READ_WRITE_TIMEOUT_MS }),
        withNetwork(getDocsFromServer(collection(db, 'users', uid, 'sentRequests')), { timeoutMs: READ_WRITE_TIMEOUT_MS }),
        withNetwork(getDocsFromServer(collection(db, 'users', uid, 'friends')), { timeoutMs: READ_WRITE_TIMEOUT_MS }),
      ])
      const fresh = {
        incoming: documentsFromSnapshot(incoming),
        outgoing: documentsFromSnapshot(outgoing),
        friends: documentsFromSnapshot(friends),
      }
      if (uid !== activeUidRef.current) return
      friendDataRef.current = fresh
      setFriendsCache(uid, fresh)
      setFriendData(fresh)
      setListenerError(null)
    } finally {
      setRefreshing(false)
    }
  }, [user?.uid])

  const value = {
    ...friendData,
    loading,
    refreshing,
    listenerError,
    applyLocalData,
    refresh,
    sendRequest,
    acceptRequest,
    rejectRequest,
    cancelRequest,
    dismissRejected,
    removeFriend: removeFriendFromList,
  }

  return <FriendsContext.Provider value={value}>{children}</FriendsContext.Provider>
}

export function useFriends() {
  const context = useContext(FriendsContext)
  if (!context) throw new Error('useFriends must be used within a FriendsProvider')
  return context
}
