import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  ConnectionQuality,
  ConnectionState,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
} from 'livekit-client'
import { RoomAudioRenderer, RoomContext } from '@livekit/components-react'
import { fetchLiveKitToken } from '../services/livekitTokenService'
import CallStatusBanner from '../components/room/CallStatusBanner'
import MediaPermissionsDialog from '../components/room/MediaPermissionsDialog'

const LiveKitCallContext = createContext(null)

export function useLiveKitCall() {
  return useContext(LiveKitCallContext)
}

export function LiveKitCallProvider({
  roomCode,
  user,
  enabled = true,
  onToast,
  children,
}) {
  const [room, setRoom] = useState(null)
  const [connected, setConnected] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [reconnecting, setReconnecting] = useState(false)
  const [reconnected, setReconnected] = useState(false)
  const [disconnected, setDisconnected] = useState(false)
  const [audioBlocked, setAudioBlocked] = useState(false)

  const [cameraState, setCameraState] = useState('off') // 'off' | 'on' | 'loading' | 'disabled'
  const [micState, setMicState] = useState('off')       // 'off' | 'on' | 'loading' | 'disabled'
  const [cameraDisabledReason, setCameraDisabledReason] = useState('')
  const [micDisabledReason, setMicDisabledReason] = useState('')

  const [permissionDialog, setPermissionDialog] = useState({ isOpen: false, kind: 'media' })
  const [participantsVersion, setParticipantsVersion] = useState(0)

  const roomRef = useRef(null)
  const activeConnectingRoomRef = useRef(null)
  const connectionAttemptRef = useRef(0)
  const abortControllerRef = useRef(null)
  const isIntentionalDisconnectRef = useRef(false)
  const onToastRef = useRef(onToast)
  onToastRef.current = onToast

  const bumpParticipants = useCallback(() => {
    setParticipantsVersion((v) => v + 1)
  }, [])

  // Disconnect and release all hardware tracks cleanly
  const disconnectCleanly = useCallback(async () => {
    isIntentionalDisconnectRef.current = true
    connectionAttemptRef.current += 1 // Invalidate any in-flight attempt immediately
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      abortControllerRef.current = null
    }

    const currentRoom = roomRef.current || activeConnectingRoomRef.current
    activeConnectingRoomRef.current = null
    roomRef.current = null

    if (currentRoom) {
      try {
        if (currentRoom.localParticipant) {
          const tracks = Array.from(currentRoom.localParticipant.trackPublications?.values?.() || [])
          for (const pub of tracks) {
            try {
              if (pub.track) {
                pub.track.stop()
                currentRoom.localParticipant.unpublishTrack(pub.track)
              }
            } catch {
              // Ignore unpublish errors during teardown
            }
          }
        }
        await currentRoom.disconnect()
      } catch (err) {
        if (import.meta.env.DEV) console.warn('[livekit] Error during disconnect:', err)
      }
    }

    setRoom(null)
    setConnected(false)
    setConnecting(false)
    setReconnecting(false)
    setReconnected(false)
    setDisconnected(false)
    setAudioBlocked(false)
    setCameraState('off')
    setMicState('off')
    setCameraDisabledReason('')
    setMicDisabledReason('')
  }, [])

  // Connect to LiveKit Room
  const connectRoom = useCallback(async () => {
    if (!enabled || !roomCode || !user?.uid) return

    await disconnectCleanly()
    isIntentionalDisconnectRef.current = false

    const attemptId = ++connectionAttemptRef.current
    const abortController = new AbortController()
    abortControllerRef.current = abortController

    setConnecting(true)
    setDisconnected(false)

    let livekitRoom = null

    try {
      const { token, url } = await fetchLiveKitToken({
        roomCode,
        user,
        signal: abortController.signal,
        onStatusChange: (statusMsg) => {
          if (import.meta.env.DEV) console.info('[livekit]', statusMsg)
        },
      })

      // Check if attempt was superseded during token fetch
      if (connectionAttemptRef.current !== attemptId || abortController.signal.aborted) {
        return
      }

      livekitRoom = new Room({
        autoSubscribe: true,
        adaptiveStream: false,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: VideoPresets.h720.resolution,
        },
        publishDefaults: {
          simulcast: true,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
          videoCodec: 'vp8',
        },
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })

      activeConnectingRoomRef.current = livekitRoom

      // Event handlers
      livekitRoom.on(RoomEvent.Connected, () => {
        if (connectionAttemptRef.current !== attemptId) return
        setConnected(true)
        setConnecting(false)
        setReconnecting(false)
        setDisconnected(false)

        // Ensure all remote tracks already in room are subscribed
        try {
          if (livekitRoom.remoteParticipants) {
            for (const remoteP of livekitRoom.remoteParticipants.values()) {
              if (remoteP?.trackPublications) {
                for (const pub of remoteP.trackPublications.values()) {
                  if (pub && typeof pub.setSubscribed === 'function' && !pub.isSubscribed) {
                    pub.setSubscribed(true)
                  }
                }
              }
            }
          }
        } catch {}
        bumpParticipants()
      })

      livekitRoom.on(RoomEvent.Reconnecting, () => {
        if (connectionAttemptRef.current !== attemptId) return
        setReconnecting(true)
        setReconnected(false)
      })

      livekitRoom.on(RoomEvent.Reconnected, () => {
        if (connectionAttemptRef.current !== attemptId) return
        setReconnecting(false)
        setReconnected(true)
        bumpParticipants()
      })

      livekitRoom.on(RoomEvent.Disconnected, (reason) => {
        if (connectionAttemptRef.current !== attemptId) return
        setConnected(false)
        setReconnecting(false)
        if (!isIntentionalDisconnectRef.current) {
          setDisconnected(true)
          if (import.meta.env.DEV) console.warn('[livekit] Disconnected unexpectedly:', reason)
        }
        bumpParticipants()
      })

      livekitRoom.on(RoomEvent.AudioPlaybackStatusChanged, () => {
        if (connectionAttemptRef.current !== attemptId) return
        setAudioBlocked(!livekitRoom.canPlaybackAudio)
      })

      livekitRoom.on(RoomEvent.ParticipantConnected, (p) => {
        if (p?.trackPublications) {
          for (const pub of p.trackPublications.values()) {
            if (pub && typeof pub.setSubscribed === 'function' && !pub.isSubscribed) {
              pub.setSubscribed(true)
            }
          }
        }
        bumpParticipants()
      })

      livekitRoom.on(RoomEvent.ParticipantDisconnected, bumpParticipants)

      livekitRoom.on(RoomEvent.TrackPublished, (pub) => {
        if (pub && typeof pub.setSubscribed === 'function' && !pub.isSubscribed) {
          pub.setSubscribed(true)
        }
        bumpParticipants()
      })

      livekitRoom.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        if (track.kind === Track.Kind.Audio && !participant?.isLocal) {
          try {
            const el = track.attach()
            el.setAttribute('data-livekit-remote-audio', participant?.identity || '')
          } catch (audioErr) {
            if (import.meta.env.DEV) console.warn('[livekit] Error attaching remote audio:', audioErr)
          }
        }
        bumpParticipants()
      })

      livekitRoom.on(RoomEvent.TrackUnsubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) {
          try {
            track.detach()
          } catch {}
        }
        bumpParticipants()
      })

      livekitRoom.on(RoomEvent.TrackMuted, bumpParticipants)
      livekitRoom.on(RoomEvent.TrackUnmuted, bumpParticipants)
      livekitRoom.on(RoomEvent.TrackStreamStateChanged, bumpParticipants)
      livekitRoom.on(RoomEvent.LocalTrackPublished, bumpParticipants)
      livekitRoom.on(RoomEvent.LocalTrackUnpublished, bumpParticipants)
      livekitRoom.on(RoomEvent.ActiveSpeakersChanged, bumpParticipants)
      livekitRoom.on(RoomEvent.ConnectionQualityChanged, bumpParticipants)

      // Connect with mic & camera OFF by default
      await livekitRoom.connect(url, token, {
        autoSubscribe: true,
      })

      // Check if attempt was superseded during connect
      if (connectionAttemptRef.current !== attemptId || abortController.signal.aborted) {
        try {
          await livekitRoom.disconnect()
        } catch {}
        return
      }

      roomRef.current = livekitRoom
      activeConnectingRoomRef.current = null
      setRoom(livekitRoom)
      setConnected(true)
      setConnecting(false)
      setDisconnected(false)
      setAudioBlocked(!livekitRoom.canPlaybackAudio)
      bumpParticipants()
    } catch (err) {
      if (livekitRoom) {
        try {
          await livekitRoom.disconnect()
        } catch {}
      }
      activeConnectingRoomRef.current = null

      if (connectionAttemptRef.current !== attemptId || abortController.signal.aborted || err?.code === 'aborted') {
        return
      }

      setConnecting(false)
      setConnected(false)
      setDisconnected(true)
      console.warn('[livekit] Connect failure:', {
        code: err?.code || 'server_error',
        message: err?.message,
      })

      let title = 'Call unavailable'
      let message = 'Could not connect to the video/audio call service.'

      const code = err?.code || ''
      if (code === 'not_a_member' || code === 'not-in-room' || err?.status === 403) {
        title = 'Room access error'
        message = 'You are not recognized as a member of this room yet. Click Rejoin to retry.'
      } else if (code === 'rate_limited' || code === 'rate-limited' || err?.status === 429) {
        title = 'Too many attempts'
        message = 'Too many token requests. Please wait a moment and try again.'
      } else if (code === 'token_expired' || code === 'token-expired') {
        title = 'Session expired'
        message = 'Your session expired. Reconnecting…'
      } else if (code === 'token_invalid' || code === 'token-invalid' || code === 'not-logged-in' || err?.status === 401) {
        title = 'Authentication failed'
        message = 'Please refresh or sign in again.'
      } else if (code === 'room_not_found') {
        title = 'Room not found'
        message = 'This room could not be found.'
      } else {
        title = 'Call connection failed'
        message = 'Could not connect to the call service. Click Rejoin to retry.'
      }

      onToastRef.current?.({
        type: 'error',
        title,
        message,
      })
    }
  }, [enabled, roomCode, user, disconnectCleanly, bumpParticipants])

  const rejoinCall = useCallback(async () => {
    await connectRoom()
  }, [connectRoom])

  // Lifecycle effect
  useEffect(() => {
    if (enabled && roomCode && user?.uid) {
      void connectRoom()
    } else {
      void disconnectCleanly()
    }

    return () => {
      connectionAttemptRef.current += 1
      void disconnectCleanly()
    }
  }, [enabled, roomCode, user?.uid, connectRoom, disconnectCleanly])

  // Toggle Microphone
  const toggleMic = useCallback(async () => {
    if (connecting) {
      onToastRef.current?.({
        type: 'info',
        title: 'Connecting...',
        message: 'The call is currently connecting. Please wait a moment.',
      })
      return
    }

    const currentRoom = roomRef.current
    if (!currentRoom || !connected) {
      onToastRef.current?.({
        type: 'error',
        title: 'Call not connected',
        message: 'Call is not connected. Click Rejoin to connect.',
      })
      return
    }

    if (micState === 'loading') return
    const nextState = micState === 'off'

    setMicState('loading')
    try {
      await currentRoom.localParticipant.setMicrophoneEnabled(nextState)
      setMicState(nextState ? 'on' : 'off')
      setMicDisabledReason('')
      bumpParticipants()

      // Track listener for hardware unplug / ended
      if (nextState) {
        const audioPub = currentRoom.localParticipant.getTrackPublication(Track.Source.Microphone)
        const mediaStreamTrack = audioPub?.track?.mediaStreamTrack
        if (mediaStreamTrack) {
          mediaStreamTrack.onended = () => {
            setMicState('off')
            bumpParticipants()
            onToastRef.current?.({
              type: 'error',
              title: 'Microphone disconnected',
              message: 'Your microphone device was unplugged or disconnected.',
            })
          }
        }
      }
    } catch (err) {
      setMicState('off')
      const name = err?.name || ''
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicDisabledReason('Microphone permission denied')
        setPermissionDialog({ isOpen: true, kind: 'mic' })
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setMicDisabledReason('No microphone device found')
        onToastRef.current?.({
          type: 'error',
          title: 'No microphone found',
          message: 'Please connect a microphone to your device.',
        })
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        onToastRef.current?.({
          type: 'error',
          title: 'Microphone in use',
          message: 'Your microphone is already in use by another application.',
        })
      } else {
        onToastRef.current?.({
          type: 'error',
          title: 'Microphone error',
          message: err?.message || 'Could not toggle microphone.',
        })
      }
    }
  }, [connected, connecting, micState, bumpParticipants])

  // Toggle Camera
  const toggleCamera = useCallback(async () => {
    if (connecting) {
      onToastRef.current?.({
        type: 'info',
        title: 'Connecting...',
        message: 'The call is currently connecting. Please wait a moment.',
      })
      return
    }

    const currentRoom = roomRef.current
    if (!currentRoom || !connected) {
      onToastRef.current?.({
        type: 'error',
        title: 'Call not connected',
        message: 'Call is not connected. Click Rejoin to connect.',
      })
      return
    }

    if (cameraState === 'loading') return
    const nextState = cameraState === 'off'

    setCameraState('loading')
    try {
      await currentRoom.localParticipant.setCameraEnabled(nextState)
      setCameraState(nextState ? 'on' : 'off')
      setCameraDisabledReason('')
      bumpParticipants()

      // Track listener for hardware unplug / ended
      if (nextState) {
        const videoPub = currentRoom.localParticipant.getTrackPublication(Track.Source.Camera)
        const mediaStreamTrack = videoPub?.track?.mediaStreamTrack
        if (mediaStreamTrack) {
          mediaStreamTrack.onended = () => {
            setCameraState('off')
            bumpParticipants()
            onToastRef.current?.({
              type: 'error',
              title: 'Camera disconnected',
              message: 'Your camera device was unplugged or disconnected.',
            })
          }
        }
      }
    } catch (err) {
      setCameraState('off')
      const name = err?.name || ''
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setCameraDisabledReason('Camera permission denied')
        setPermissionDialog({ isOpen: true, kind: 'camera' })
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setCameraDisabledReason('No camera device found')
        onToastRef.current?.({
          type: 'error',
          title: 'No camera found',
          message: 'Please connect a camera to your device.',
        })
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        onToastRef.current?.({
          type: 'error',
          title: 'Camera in use',
          message: 'Your camera is already in use by another application.',
        })
      } else {
        onToastRef.current?.({
          type: 'error',
          title: 'Camera error',
          message: err?.message || 'Could not toggle camera.',
        })
      }
    }
  }, [connected, connecting, cameraState, bumpParticipants])

  // Resume blocked autoplay audio
  const resumeAudio = useCallback(async () => {
    const currentRoom = roomRef.current
    if (currentRoom) {
      try {
        await currentRoom.startAudio()
        setAudioBlocked(false)
      } catch (err) {
        if (import.meta.env.DEV) console.warn('[livekit] startAudio error:', err)
      }
    }
  }, [])

  // Helper to get participant audio/video state by identity (Firebase UID)
  const getParticipantCallState = useCallback((uid) => {
    const currentRoom = roomRef.current
    if (!currentRoom || !uid) {
      return {
        hasParticipant: false,
        isSpeaking: false,
        isMicOn: false,
        isCameraOn: false,
        videoTrack: null,
        connectionQuality: ConnectionQuality.Unknown,
      }
    }

    const participant = (typeof currentRoom.getParticipantByIdentity === 'function'
      ? currentRoom.getParticipantByIdentity(uid)
      : null) ||
      (currentRoom.localParticipant?.identity === uid ? currentRoom.localParticipant : null) ||
      currentRoom.remoteParticipants?.get?.(uid) ||
      Array.from(currentRoom.remoteParticipants?.values?.() || []).find((p) => p.identity === uid)

    if (!participant) {
      return {
        hasParticipant: false,
        isSpeaking: false,
        isMicOn: false,
        isCameraOn: false,
        videoTrack: null,
        connectionQuality: ConnectionQuality.Unknown,
      }
    }

    const isLocal = Boolean(participant.isLocal || currentRoom.localParticipant?.identity === uid)
    const videoPub = participant.getTrackPublication(Track.Source.Camera)
    const audioPub = participant.getTrackPublication(Track.Source.Microphone)

    const isCameraOn = Boolean(videoPub && !videoPub.isMuted && videoPub.track)
    const isMicOn = Boolean(audioPub && !audioPub.isMuted)
    const isSpeaking = Boolean(participant.isSpeaking)
    const connectionQuality = participant.connectionQuality || ConnectionQuality.Unknown

    return {
      hasParticipant: true,
      participant,
      isLocal,
      isSpeaking,
      isMicOn,
      isCameraOn,
      videoTrack: isCameraOn ? videoPub.track : null,
      audioTrack: audioPub?.track || null,
      connectionQuality,
    }
  }, [participantsVersion]) // eslint-disable-line react-hooks/exhaustive-deps

  const contextValue = {
    room,
    connected,
    connecting,
    reconnecting,
    reconnected,
    disconnected,
    audioBlocked,
    cameraState,
    micState,
    cameraDisabledReason,
    micDisabledReason,
    toggleCamera,
    toggleMic,
    rejoinCall,
    resumeAudio,
    getParticipantCallState,
    disconnectCleanly,
  }

  return (
    <LiveKitCallContext.Provider value={contextValue}>
      {room ? (
        <RoomContext.Provider value={room}>
          {children}
          {/* Automatically renders remote audio */}
          <RoomAudioRenderer room={room} />
        </RoomContext.Provider>
      ) : (
        children
      )}

      {/* Floating Status and Autoplay banners */}
      <CallStatusBanner
        reconnecting={reconnecting}
        reconnected={reconnected}
        disconnected={disconnected}
        audioBlocked={audioBlocked}
        onRejoin={rejoinCall}
        onResumeAudio={resumeAudio}
      />

      {/* Permission Denied Modal */}
      <MediaPermissionsDialog
        isOpen={permissionDialog.isOpen}
        kind={permissionDialog.kind}
        onClose={() => setPermissionDialog({ isOpen: false, kind: 'media' })}
        onRetry={() => {
          if (permissionDialog.kind === 'camera') toggleCamera()
          else if (permissionDialog.kind === 'mic') toggleMic()
        }}
      />
    </LiveKitCallContext.Provider>
  )
}
