// Personal per-user audio/subtitle track session for the local video player.
// Created when a video file is picked; reads embedded tracks in the background
// (byte slices only, never the whole file) and exposes snapshots through
// onChange. Audio and subtitle choices never touch the server, Firestore or
// Realtime Database — they are purely local to this browser tab.

import { AudioSwitchEngine, loadMediabunny } from './audioSwitchEngine'
import { readEmbeddedSubtitles, subtitleLabelFor, languageDisplayName, normalizeLanguage } from './mediaSubtitleReaders'

export function createLocalTrackSession({ file, video, sourceUrl, onChange, onError }) {
  const cancelRef = { current: false }
  let disposed = false
  let status = 'reading'
  let audioTracks = []
  let subtitleTracks = []
  let selectedAudioId = null
  let selectedSubtitleId = null
  let engine = null
  let videoTrackRef = null
  let audioKnown = false
  let subtitlesKnown = false

  function emit() {
    if (disposed) return
    onChange({
      status,
      audioKnown,
      subtitlesKnown,
      audio: audioTracks.map(({ inputTrack, ...rest }) => rest),
      subtitles: subtitleTracks.map(({ containerTrack, textTrack, ...rest }) => rest),
      selectedAudioId,
      selectedSubtitleId,
      engineActive: Boolean(engine?.active),
    })
  }

  // TextTracks cannot be removed from a video element, so creation is
  // idempotent (StrictMode double-effects and remounts reuse the same track).
  function ensureTextTrack(view) {
    if (view.textTrack) return view.textTrack
    let textTrack = Array.from(video.textTracks || []).find((track) => track.__wpTrackId === view.id)
    if (!textTrack) {
      textTrack = video.addTextTrack('subtitles', subtitleLabelFor(view) || 'Subtitles', normalizeLanguage(view.language) || '')
      textTrack.__wpTrackId = view.id
    }
    textTrack.mode = selectedSubtitleId === view.id ? 'showing' : 'disabled'
    view.textTrack = textTrack
    return textTrack
  }

  async function probeAudio() {
    try {
      const mediabunny = await loadMediabunny()
      if (disposed || cancelRef.current) return
      const { Input, ALL_FORMATS, BlobSource } = mediabunny
      const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
      const [tracks, primaryVideo] = await Promise.all([
        input.getAudioTracks(),
        input.getPrimaryVideoTrack().catch(() => null),
      ])
      if (disposed || cancelRef.current) return
      videoTrackRef = primaryVideo
      // Browsers with native audioTracks (Safari) decode audio themselves, so
      // playability there is not limited to what WebCodecs reports.
      const hasNativeAudioTracks = typeof video.audioTracks !== 'undefined'
      const views = []
      for (const [index, track] of tracks.entries()) {
        const [languageCode, name, disposition, playable] = await Promise.all([
          track.getLanguageCode().catch(() => null),
          track.getName().catch(() => null),
          track.getDisposition().catch(() => null),
          hasNativeAudioTracks ? Promise.resolve(true) : track.canDecode().catch(() => false),
        ])
        if (disposed || cancelRef.current) return
        views.push({
          id: `audio-${index}`,
          label: name?.trim() || languageDisplayName(languageCode) || `Audio track ${index + 1}`,
          language: languageCode,
          isDefault: Boolean(disposition?.default),
          playable: Boolean(playable),
          note: null,
          inputTrack: track,
        })
      }
      audioTracks = views
      const defaultTrack = views.find((track) => track.isDefault)
      selectedAudioId = defaultTrack?.id ?? views[0]?.id ?? null
      audioKnown = true
      status = 'ready'
      emit()
    } catch {
      if (disposed || cancelRef.current) return
      audioTracks = []
      audioKnown = true
      status = 'ready'
      emit()
      onError?.(new Error('Audio and subtitle tracks could not be read from this file.'))
    }
  }

  function handleCues(containerTrack, cues) {
    const view = subtitleTracks.find((track) => track.containerTrack === containerTrack)
    if (!view) return
    const textTrack = ensureTextTrack(view)
    cues.forEach((cue) => {
      const vttCue = new VTTCue(Math.max(0, cue.start), Math.max(cue.start + 0.2, cue.end), cue.text)
      cue.__vtt = vttCue
      textTrack.addCue(vttCue)
    })
  }

  async function readSubtitles() {
    try {
      await readEmbeddedSubtitles(file, file.name, {
        onTracks: (tracks) => {
          if (disposed || cancelRef.current) return
          subtitleTracks = tracks.map((track) => ({
            ...track,
            label: subtitleLabelFor(track),
            playable: track.supported,
            textTrack: null,
          }))
          const defaultTrack = subtitleTracks.find((track) => track.isDefault && track.playable)
          selectedSubtitleId = defaultTrack?.id ?? null
          subtitlesKnown = true
          status = 'ready'
          emit()
        },
        onCues: handleCues,
      }, cancelRef)
    } catch {
      if (disposed || cancelRef.current) return
      onError?.(new Error('Subtitle tracks could not be read from this file.'))
    }
  }

  function handleEngineError(error) {
    // The engine already restored the original source; just surface the issue.
    emit()
    onError?.(error)
  }

  async function selectAudio(id) {
    if (disposed || id === selectedAudioId || status !== 'ready') return
    const view = audioTracks.find((track) => track.id === id)
    if (!view) return

    const nativeList = typeof video.audioTracks !== 'undefined' ? video.audioTracks : null
    if (nativeList && nativeList.length === audioTracks.length) {
      Array.from(nativeList).forEach((nativeTrack, index) => {
        nativeTrack.enabled = audioTracks[index]?.id === id
      })
      selectedAudioId = id
      emit()
      return
    }

    if (!view.playable) {
      onError?.(new Error('This audio codec is not supported by your browser.'))
      return
    }
    if (!videoTrackRef) {
      onError?.(new Error('Audio switching is not available for this file.'))
      return
    }
    try {
      if (!engine) {
        engine = new AudioSwitchEngine({ video, sourceUrl, onError: handleEngineError })
      }
      const atTime = Number.isFinite(video.currentTime) ? video.currentTime : 0
      const params = { file, videoTrack: videoTrackRef, audioTrack: view.inputTrack, atTime }
      if (engine.active) await engine.switchAudio(params)
      else await engine.activate(params)
      selectedAudioId = id
      emit()
    } catch (error) {
      onError?.(error)
    }
  }

  function selectSubtitle(id) {
    if (disposed) return
    selectedSubtitleId = id ?? null
    subtitleTracks.forEach((view) => {
      if (view.textTrack) view.textTrack.mode = view.id === selectedSubtitleId ? 'showing' : 'disabled'
    })
    emit()
  }

  function dispose() {
    if (disposed) return
    disposed = true
    cancelRef.current = true
    engine?.destroy()
    engine = null
  }

  void probeAudio()
  void readSubtitles()
  emit()

  return { selectAudio, selectSubtitle, dispose }
}
