// MediaSource-based personal audio switching. When the user picks an audio
// track, the video track plus the chosen audio track are remuxed (no
// re-encoding) into a fragmented MP4 and streamed into the video element via
// MediaSource Extensions. Data is read from the local File as byte slices only
// as playback needs it, so multi-GB files never live in memory.
// The room sync engine is untouched: it only drives currentTime, playbackRate,
// play and pause on the video element, all of which behave the same on a
// MediaSource-backed element. Seeks to unbuffered positions stay pending until
// the corresponding data is appended, exactly like any streaming player.

const LOOKAHEAD_SECONDS = 20
const MAX_QUEUED_CHUNKS = 12
const PUMP_INTERVAL_MS = 250

let mediabunnyPromise = null
export function loadMediabunny() {
  if (!mediabunnyPromise) mediabunnyPromise = import('mediabunny')
  return mediabunnyPromise
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export class AudioSwitchEngine {
  constructor({ video, sourceUrl, onError }) {
    this.video = video
    this.sourceUrl = sourceUrl
    this.onError = onError
    this.destroyed = false
    this.active = false
    this.gen = 0
    this.listenerAbort = null
    this.mediaSource = null
    this.objectUrl = null
    this.sourceBuffer = null
    this.queue = []
    this.appending = false
    this.drainResolvers = []
    this.eofQueued = false
    this.hasAppended = false
    this.switchStartAt = null
  }

  // Starts MediaSource playback with the given audio track at `atTime`.
  async activate({ file, videoTrack, audioTrack, atTime }) {
    await this.build({ file, videoTrack, audioTrack, atTime, wasPlaying: !this.video.paused })
  }

  // Rebuilds the MediaSource with a different audio track at the same position.
  async switchAudio({ file, videoTrack, audioTrack, atTime }) {
    await this.build({ file, videoTrack, audioTrack, atTime, wasPlaying: !this.video.paused })
  }

  async build({ file, videoTrack, audioTrack, atTime, wasPlaying }) {
    this.stopInternal({ restoreSource: false })
    this.gen += 1
    const generation = this.gen
    this.wasPlaying = wasPlaying
    // Loading a new src resets playbackRate to the element default, so the
    // room speed has to be captured now and reapplied once data flows.
    const playbackRate = this.video.playbackRate
    this.switchStartAt = atTime

    if (typeof window === 'undefined' || !window.MediaSource) {
      throw new Error('Audio switching is not supported by this browser.')
    }
    const mediabunny = await loadMediabunny()
    if (this.destroyed || generation !== this.gen) return
    this.mediabunny = mediabunny
    this.file = file
    this.videoTrack = videoTrack
    this.audioTrack = audioTrack

    const videoConfig = await videoTrack.getDecoderConfig()
    const audioConfig = await audioTrack.getDecoderConfig()
    if (this.destroyed || generation !== this.gen) return
    if (!videoConfig || !audioConfig) {
      throw new Error('This audio track cannot be played by your browser.')
    }
    const mimeType = `video/mp4; codecs="${videoConfig.codec},${audioConfig.codec}"`
    if (!MediaSource.isTypeSupported(mimeType)) {
      throw new Error('This audio track format cannot be played by your browser.')
    }

    this.mediaSource = new MediaSource()
    this.mediaSource.addEventListener('sourceopen', () => {
      if (this.destroyed || generation !== this.gen) return
      try {
        this.sourceBuffer = this.mediaSource.addSourceBuffer(mimeType)
        this.sourceBuffer.mode = 'segments'
        this.sourceBuffer.addEventListener('updateend', this.handleUpdateEnd)
        this.sourceBuffer.addEventListener('error', () => this.fail(new Error('The video could not continue playing after the audio change.')))
        this.video.currentTime = atTime
        this.video.playbackRate = playbackRate
        if (this.wasPlaying) {
          const played = this.video.play()
          if (played?.catch) played.catch(() => {})
        }
        void this.feedLoop(generation, atTime, false)
      } catch (error) {
        this.fail(error)
      }
    }, { once: true })

    this.objectUrl = URL.createObjectURL(this.mediaSource)
    this.video.src = this.objectUrl
    this.active = true

    this.listenerAbort = new AbortController()
    this.video.addEventListener('seeking', this.handleSeeking, { signal: this.listenerAbort.signal })
  }

  handleUpdateEnd = () => {
    this.appending = false
    this.pumpQueue()
    this.settleEndOfStream()
    if (this.drainResolvers.length > 0 && !this.appending) {
      const resolvers = this.drainResolvers.splice(0)
      resolvers.forEach((resolve) => resolve())
    }
  }

  handleSeeking = () => {
    if (this.destroyed || !this.active) return
    // Until the first append the only seeks are the source swap resetting the
    // position and the restore of the switch position. Reacting to them would
    // race `sourceopen` and leave the element empty at 0:00. A real user seek
    // during that window becomes the default playback start position and is
    // handled by the seek that fires once data exists.
    if (!this.hasAppended) return
    const target = this.video.currentTime
    if (this.isBufferedCovering(target)) return
    void this.restartAt(target)
  }

  isBufferedCovering(time) {
    const buffered = this.sourceBuffer?.buffered
    if (!buffered) return false
    for (let i = 0; i < buffered.length; i += 1) {
      if (time >= buffered.start(i) && time < buffered.end(i)) return true
    }
    return false
  }

  async restartAt(time) {
    const sourceBuffer = this.sourceBuffer
    if (!sourceBuffer) return
    this.gen += 1
    const generation = this.gen
    try {
      if (this.output) await this.output.cancel()
    } catch {
      /* the output may already be closed */
    }
    this.queue.length = 0
    try {
      if (sourceBuffer.buffered.length > 0 && time < sourceBuffer.buffered.start(0)) {
        sourceBuffer.abort?.()
        await new Promise((resolve) => {
          const done = () => {
            sourceBuffer.removeEventListener('updateend', done)
            resolve()
          }
          sourceBuffer.addEventListener('updateend', done)
          sourceBuffer.remove(0, Infinity)
        })
      }
    } catch (error) {
      this.fail(error)
      return
    }
    if (this.destroyed || generation !== this.gen) return
    void this.feedLoop(generation, time, true)
  }

  async feedLoop(generation, startAt, skipInitChunks) {
    const { EncodedPacketSink, Output, NullTarget, Mp4OutputFormat, EncodedVideoPacketSource, EncodedAudioPacketSource } = this.mediabunny
    try {
      const videoSink = new EncodedPacketSink(this.videoTrack)
      const audioSink = new EncodedPacketSink(this.audioTrack)
      this.eofQueued = false
      this.pendingMoof = null
      let lastVideoTimestamp = -1
      let lastAudioTimestamp = -1

      const output = new Output({
        target: new NullTarget(),
        format: new Mp4OutputFormat({
          fastStart: 'fragmented',
          onFtyp: (data) => {
            if (!skipInitChunks) this.enqueue(generation, { data })
          },
          onMoov: (data) => {
            if (!skipInitChunks) this.enqueue(generation, { data })
          },
          onMoof: (data) => {
            this.pendingMoof = data
          },
          onMdat: (data) => {
            const moof = this.pendingMoof
            this.pendingMoof = null
            if (moof) {
              const segment = new Uint8Array(moof.length + data.length)
              segment.set(moof, 0)
              segment.set(data, moof.length)
              this.enqueue(generation, { data: segment })
            }
          },
        }),
      })
      this.output = output
      this.vSource = new EncodedVideoPacketSource(this.videoTrack.codec)
      this.aSource = new EncodedAudioPacketSource(this.audioTrack.codec)
      output.addVideoTrack(this.vSource)
      output.addAudioTrack(this.aSource)
      await output.start()
      if (this.destroyed || generation !== this.gen) return

      const videoConfig = await this.videoTrack.getDecoderConfig()
      const audioConfig = await this.audioTrack.getDecoderConfig()
      let videoPacket = await videoSink.getKeyPacket(startAt, { verifyKeyPackets: true })
      let audioPacket = await audioSink.getPacket(startAt)
      if (!audioPacket) audioPacket = await audioSink.getFirstPacket()
      let sentVideoConfig = false
      let sentAudioConfig = false

      while (!this.destroyed && generation === this.gen) {
        if (!videoPacket && !audioPacket) {
          await output.finalize()
          if (this.destroyed || generation !== this.gen) return
          this.eofQueued = true
          this.settleEndOfStream()
          return
        }
        const horizon = (Number.isFinite(this.video.currentTime) ? this.video.currentTime : startAt) + LOOKAHEAD_SECONDS
        let didWork = false
        if (videoPacket && (lastVideoTimestamp < 0 || videoPacket.timestamp < horizon)) {
          await this.waitForQueueDrain(generation)
          if (this.destroyed || generation !== this.gen) return
          await this.vSource.add(videoPacket, !sentVideoConfig ? { decoderConfig: videoConfig } : undefined)
          sentVideoConfig = true
          lastVideoTimestamp = videoPacket.timestamp
          videoPacket = await videoSink.getNextPacket(videoPacket)
          didWork = true
        }
        if (!this.destroyed && generation === this.gen && audioPacket && (lastAudioTimestamp < 0 || audioPacket.timestamp < horizon)) {
          await this.waitForQueueDrain(generation)
          if (this.destroyed || generation !== this.gen) return
          await this.aSource.add(audioPacket, !sentAudioConfig ? { decoderConfig: audioConfig } : undefined)
          sentAudioConfig = true
          lastAudioTimestamp = audioPacket.timestamp
          audioPacket = await audioSink.getNextPacket(audioPacket)
          didWork = true
        }
        if (!didWork) await sleep(PUMP_INTERVAL_MS)
      }
    } catch (error) {
      if (!this.destroyed && generation === this.gen) this.fail(error)
    }
  }

  enqueue(generation, chunk) {
    if (this.destroyed || generation !== this.gen) return
    this.queue.push(chunk)
    this.hasAppended = true
    this.pumpQueue()
  }

  pumpQueue() {
    if (this.appending || this.destroyed || !this.sourceBuffer) return
    const chunk = this.queue.shift()
    if (!chunk) return
    this.appending = true
    try {
      this.sourceBuffer.appendBuffer(chunk.data)
    } catch (error) {
      this.appending = false
      this.fail(error)
    }
  }

  settleEndOfStream() {
    if (this.destroyed || !this.eofQueued || this.appending || this.queue.length > 0) return
    try {
      if (this.mediaSource?.readyState === 'open') this.mediaSource.endOfStream()
    } catch {
      /* endOfStream can race with a restart; the next restart rebuilds anyway */
    }
  }

  async waitForQueueDrain(generation) {
    while (!this.destroyed && generation === this.gen && this.queue.length > MAX_QUEUED_CHUNKS) {
      await new Promise((resolve) => this.drainResolvers.push(resolve))
    }
  }

  fail(error) {
    if (this.destroyed) return
    // A failure right after a source swap leaves currentTime at 0; restore the
    // position the switch started from instead.
    const restoreTime = this.video.currentTime > 0 ? this.video.currentTime : this.switchStartAt || 0
    const wasPlaying = !this.video.paused || this.wasPlaying
    this.stopInternal({ restoreSource: true, restoreTime, wasPlaying })
    this.onError?.(error)
  }

  stopInternal({ restoreSource, restoreTime = 0, wasPlaying = false }) {
    this.gen += 1
    this.active = false
    this.eofQueued = false
    this.queue.length = 0
    this.drainResolvers.splice(0).forEach((resolve) => resolve())
    if (this.listenerAbort) {
      this.listenerAbort.abort()
      this.listenerAbort = null
    }
    const sourceBuffer = this.sourceBuffer
    this.sourceBuffer = null
    if (sourceBuffer) {
      try {
        sourceBuffer.removeEventListener('updateend', this.handleUpdateEnd)
        sourceBuffer.abort?.()
      } catch {
        /* the buffer may already be detached */
      }
    }
    const output = this.output
    this.output = null
    if (output) output.cancel?.().catch?.(() => {})
    this.mediaSource = null
    if (restoreSource && this.video) {
      this.video.src = this.sourceUrl
      this.video.load()
      if (restoreTime > 0) {
        const video = this.video
        video.addEventListener('loadedmetadata', () => {
          video.currentTime = restoreTime
          if (wasPlaying) video.play().catch(() => {})
        }, { once: true })
      }
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl)
      this.objectUrl = null
    }
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.stopInternal({ restoreSource: false })
  }
}
