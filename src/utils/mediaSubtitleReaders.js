// In-browser extraction of embedded text subtitle tracks from local video files.
// The file is never uploaded and never fully loaded: only byte ranges (slices)
// of the File are read. MP4 files are parsed with a minimal box walker, and
// Matroska/WebM files with the streaming `ebml` parser.

const MP4_SUBTITLE_HANDLERS = new Set(['sbtl', 'text', 'subt'])
const MP4_TEXT_SAMPLE_FORMATS = new Set(['tx3g'])
const MP4_UNSUPPORTED_SAMPLE_FORMATS = new Set(['stpp'])

const MKV_TEXT_CODECS = new Set(['S_TEXT/UTF8', 'S_TEXT/ASS', 'S_TEXT/SSA', 'S_TEXT/WEBVTT'])
const MKV_IMAGE_CODECS = new Set(['S_HDMV/PGS', 'S_VOBSUB', 'S_KATE', 'S_DVB/SUBS', 'S_DVB/TELETEXT'])
const MKV_SAMPLE_CHUNK_BYTES = 2 * 1024 * 1024

function isCancelRequested(cancelRef) {
  return Boolean(cancelRef?.current)
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function normalizeLanguage(code) {
  if (!code || code === 'und') return null
  const trimmed = String(code).trim()
  if (!trimmed || trimmed.toLowerCase() === 'und') return null
  return trimmed
}

function languageDisplayName(code) {
  const normalized = normalizeLanguage(code)
  if (!normalized) return null
  try {
    const display = new Intl.DisplayNames(['en'], { type: 'language' })
    return display.of(normalized) || normalized.toUpperCase()
  } catch {
    return normalized.toUpperCase()
  }
}

function decodeUtf8(bytes) {
  try {
    return new TextDecoder('utf-8').decode(bytes)
  } catch {
    return ''
  }
}

function cleanCueText(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .replace(/\n+/g, '\n')
    .trim()
}

function stripAssTags(text) {
  return cleanCueText(String(text || '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/\\[Nn]/g, '\n')
    .replace(/\\h/g, ' '))
}

function parseAssTimestamp(value) {
  const match = /^(\d+):(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/.exec(String(value || '').trim())
  if (!match) return null
  const [, hours, minutes, seconds, fraction] = match
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + Number(fraction.padEnd(3, '0')) / 1000
}

function assPayloadToCue(payload) {
  const fields = String(payload || '').split(',')
  if (fields.length < 10) return null
  const start = parseAssTimestamp(fields[1])
  const end = parseAssTimestamp(fields[2])
  if (start == null || end == null) return null
  const text = stripAssTags(fields.slice(9).join(','))
  if (!text) return null
  return { start, end, text }
}

// ---------------------------------------------------------------------------
// MP4
// ---------------------------------------------------------------------------

class ByteCursor {
  constructor(view) {
    this.view = view
    this.offset = 0
  }

  get remaining() {
    return this.view.byteLength - this.offset
  }

  skip(count) {
    this.offset = Math.min(this.view.byteLength, this.offset + count)
  }

  u8() {
    if (this.remaining < 1) return 0
    return this.view.getUint8(this.offset++)
  }

  u16() {
    if (this.remaining < 2) return 0
    const value = this.view.getUint16(this.offset)
    this.offset += 2
    return value
  }

  u32() {
    if (this.remaining < 4) return 0
    const value = this.view.getUint32(this.offset)
    this.offset += 4
    return value
  }

  u64() {
    if (this.remaining < 8) return 0
    const value = this.view.getBigUint64(this.offset)
    this.offset += 8
    return Number(value)
  }

  i16() {
    if (this.remaining < 2) return 0
    const value = this.view.getInt16(this.offset)
    this.offset += 2
    return value
  }

  type() {
    if (this.remaining < 4) return ''
    let code = ''
    for (let i = 0; i < 4; i += 1) code += String.fromCharCode(this.view.getUint8(this.offset + i))
    this.offset += 4
    return code
  }
}

// Reads the box type + size at `offset` without loading the whole file.
async function readBoxHeader(file, offset) {
  const header = await file.slice(offset, offset + 16).arrayBuffer()
  if (header.byteLength < 8) return null
  const cursor = new ByteCursor(new DataView(header))
  let size = cursor.u32()
  const type = cursor.type()
  let headerBytes = 8
  if (size === 1) {
    size = cursor.u64()
    headerBytes = 16
  } else if (size === 0) {
    size = file.size - offset
  }
  if (size < headerBytes) return null
  return { type, size, headerBytes }
}

// Walks only the top-level box headers (mdat is skipped, never read) to find moov.
async function locateMoovBox(file, cancelRef) {
  let offset = 0
  while (offset + 8 <= file.size) {
    if (isCancelRequested(cancelRef)) return null
    const header = await readBoxHeader(file, offset)
    if (!header) return null
    if (header.type === 'moov') {
      return { start: offset + header.headerBytes, size: header.size - header.headerBytes }
    }
    offset += header.size
  }
  return null
}

function walkBoxes(view, startOffset, endOffset, visit) {
  const cursor = new ByteCursor(view)
  cursor.offset = startOffset
  while (cursor.offset + 8 <= endOffset) {
    const boxStart = cursor.offset
    let size = cursor.u32()
    const type = cursor.type()
    let headerBytes = 8
    if (size === 1) {
      size = cursor.u64()
      headerBytes = 16
    } else if (size === 0) {
      size = endOffset - boxStart
    }
    if (size < headerBytes || boxStart + size > endOffset) return
    visit(type, boxStart + headerBytes, boxStart + size)
    cursor.offset = boxStart + size
  }
}

function parseLanguageFromMdhd(view, bodyStart) {
  const cursor = new ByteCursor(view)
  cursor.offset = bodyStart
  const version = cursor.u8()
  cursor.skip(3 + (version === 1 ? 8 : 4) + (version === 1 ? 8 : 4))
  if (cursor.remaining < 4) return null
  const timescale = cursor.u32()
  cursor.skip(version === 1 ? 8 : 4)
  if (cursor.remaining < 2) return { timescale, language: null }
  const packed = cursor.u16()
  let language = ''
  for (let shift = 10; shift >= 0; shift -= 5) {
    language += String.fromCharCode(((packed >> shift) & 0x1f) + 0x60)
  }
  return { timescale, language }
}

function parseSampleTables(view, trakStart, trakEnd) {
  const result = { timescale: 1000, language: null, handler: null, sampleFormat: null, samples: [] }
  let stts = null
  let stsc = null
  let stsz = null
  let stco = null
  let co64 = null

  walkBoxes(view, trakStart, trakEnd, (type, bodyStart, bodyEnd) => {
    if (type === 'mdia') {
      walkBoxes(view, bodyStart, bodyEnd, (mdiaType, mdiaStart, mdiaEnd) => {
        if (mdiaType === 'mdhd') {
          Object.assign(result, parseLanguageFromMdhd(view, mdiaStart))
        } else if (mdiaType === 'hdlr') {
          const cursor = new ByteCursor(view)
          cursor.offset = mdiaStart + 8
          result.handler = cursor.type()
        } else if (mdiaType === 'minf') {
          walkBoxes(view, mdiaStart, mdiaEnd, (minfType, stblStart, stblEnd) => {
            if (minfType !== 'stbl') return
            walkBoxes(view, stblStart, stblEnd, (stblType, entryStart, entryEnd) => {
              const cursor = new ByteCursor(view)
              if (stblType === 'stsd') {
                cursor.offset = entryStart + 4
                const entryCount = cursor.u32()
                for (let i = 0; i < entryCount && cursor.remaining >= 8; i += 1) {
                  const size = cursor.u32()
                  result.sampleFormat = cursor.type()
                  if (size < 8) break
                  cursor.skip(size - 8)
                }
              } else if (stblType === 'stts') {
                cursor.offset = entryStart + 4
                const entryCount = cursor.u32()
                const entries = []
                for (let i = 0; i < entryCount && cursor.remaining >= 8; i += 1) {
                  entries.push([cursor.u32(), cursor.u32()])
                }
                stts = entries
              } else if (stblType === 'stsc') {
                cursor.offset = entryStart + 4
                const entryCount = cursor.u32()
                const entries = []
                for (let i = 0; i < entryCount && cursor.remaining >= 12; i += 1) {
                  entries.push([cursor.u32(), cursor.u32(), cursor.u32()])
                }
                stsc = entries
              } else if (stblType === 'stsz') {
                cursor.offset = entryStart + 4
                const fixedSize = cursor.u32()
                const count = cursor.u32()
                const sizes = []
                for (let i = 0; i < count; i += 1) {
                  sizes.push(fixedSize > 0 ? fixedSize : cursor.u32())
                }
                stsz = sizes
              } else if (stblType === 'stco') {
                cursor.offset = entryStart + 4
                const entryCount = cursor.u32()
                const offsets = []
                for (let i = 0; i < entryCount && cursor.remaining >= 4; i += 1) {
                  offsets.push(cursor.u32())
                }
                stco = offsets
              } else if (stblType === 'co64') {
                cursor.offset = entryStart + 4
                const entryCount = cursor.u32()
                const offsets = []
                for (let i = 0; i < entryCount && cursor.remaining >= 8; i += 1) {
                  offsets.push(cursor.u64())
                }
                co64 = offsets
              }
            })
          })
        }
      })
    }
  })

  const chunkOffsets = stco || co64 || []
  if (!stsz || !stts || !stsc || chunkOffsets.length === 0) return result

  // Map every sample to its chunk offset via the stsc run list.
  const chunkSampleCounts = new Array(chunkOffsets.length).fill(0)
  let runIndex = 0
  for (let chunk = 1; chunk <= chunkOffsets.length; chunk += 1) {
    while (runIndex + 1 < stsc.length && stsc[runIndex + 1][0] <= chunk) runIndex += 1
    chunkSampleCounts[chunk - 1] = stsc[runIndex][1]
  }

  const times = []
  let time = 0
  for (const [count, delta] of stts) {
    for (let i = 0; i < count; i += 1) {
      times.push(time)
      time += delta
    }
  }

  const samples = []
  let sampleIndex = 0
  for (let chunk = 0; chunk < chunkOffsets.length && sampleIndex < stsz.length; chunk += 1) {
    let offset = chunkOffsets[chunk]
    for (let i = 0; i < chunkSampleCounts[chunk] && sampleIndex < stsz.length; i += 1) {
      const size = stsz[sampleIndex]
      const sampleTime = times[sampleIndex] ?? time
      if (size > 0) {
        samples.push({
          time: sampleTime / result.timescale,
          offset,
          size,
        })
      }
      offset += size
      sampleIndex += 1
    }
  }
  result.samples = samples
  return result
}

function parseTx3gSample(view, sample) {
  if (sample.size < 2) return null
  const cursor = new ByteCursor(view)
  cursor.offset = sample.offset
  const textLength = cursor.u16()
  if (textLength <= sample.size - 2) {
    const bytes = new Uint8Array(view.buffer, view.byteOffset + sample.offset + 2, textLength)
    return decodeUtf8(bytes)
  }
  const bytes = new Uint8Array(view.buffer, view.byteOffset + sample.offset, sample.size)
  return decodeUtf8(bytes)
}

async function readMp4Subtitles(file, callbacks, cancelRef) {
  const { onTracks, onCues } = callbacks
  const moov = await locateMoovBox(file, cancelRef)
  if (!moov) return
  const moovBuffer = await file.slice(moov.start, moov.start + moov.size).arrayBuffer()
  if (isCancelRequested(cancelRef)) return
  const view = new DataView(moovBuffer)

  const subtitleTracks = []
  walkBoxes(view, 0, view.byteLength, (type, bodyStart, bodyEnd) => {
    if (type !== 'trak') return
    const info = parseSampleTables(view, bodyStart, bodyEnd)
    const isTextSub = MP4_SUBTITLE_HANDLERS.has(info.handler) && MP4_TEXT_SAMPLE_FORMATS.has(info.sampleFormat)
    const isXmlSub = MP4_SUBTITLE_HANDLERS.has(info.handler) && MP4_UNSUPPORTED_SAMPLE_FORMATS.has(info.sampleFormat)
    if (!isTextSub && !isXmlSub) return
    subtitleTracks.push({ info, supported: isTextSub })
  })

  if (subtitleTracks.length === 0) return
  onTracks(subtitleTracks.map((track, index) => ({
    id: `mp4-sub-${index}`,
    containerTrack: track.info,
    label: track.info.handler === 'text' || track.info.sampleFormat === 'tx3g'
      ? null
      : track.info.sampleFormat,
    language: track.info.language,
    isDefault: false,
    supported: track.supported,
    note: track.supported ? null : 'XML (TTML) subtitles are not supported.',
  })))

  for (const track of subtitleTracks) {
    if (!track.supported) continue
    const samples = track.info.samples
    const group = []
    const flushGroup = async () => {
      if (group.length === 0) return
      const first = group[0]
      const last = group[group.length - 1]
      const buffer = await file.slice(first.offset, last.offset + last.size).arrayBuffer()
      if (isCancelRequested(cancelRef)) return
      const groupView = new DataView(buffer)
      const cues = []
      for (let i = 0; i < group.length; i += 1) {
        const sample = group[i]
        const text = cleanCueText(parseTx3gSample(groupView, { ...sample, offset: sample.offset - first.offset }))
        if (!text) continue
        const next = i + 1 < group.length ? group[i + 1] : null
        cues.push({
          start: sample.time,
          end: next ? next.time : sample.time + 3,
          text,
        })
      }
      group.length = 0
      if (cues.length > 0) onCues(track.info, cues)
    }
    for (const sample of samples) {
      if (isCancelRequested(cancelRef)) return
      const previous = group[group.length - 1]
      const wouldStart = previous ? firstOffsetOf(group) : sample.offset
      if (previous && (sample.offset + sample.size - wouldStart > 256 * 1024 || group.length >= 128)) {
        await flushGroup()
      }
      group.push(sample)
    }
    await flushGroup()
  }
}

function firstOffsetOf(group) {
  return group[0].offset
}

// ---------------------------------------------------------------------------
// Matroska / WebM
// ---------------------------------------------------------------------------

function readVint(bytes, offset) {
  const first = bytes[offset]
  if (first === undefined) return null
  let length = 1
  let markerMask = 0x80
  while (length <= 8 && !(first & markerMask)) {
    markerMask >>= 1
    length += 1
  }
  if (length > 8) return null
  let value = first & (markerMask - 1)
  for (let i = 1; i < length; i += 1) {
    value = value * 256 + bytes[offset + i]
  }
  const isUnknown = value === 2 ** (7 * length) - 1
  return { value, length, isUnknown, rawWithMarker: value + markerMask }
}

function readSignedVint(bytes, offset) {
  const vint = readVint(bytes, offset)
  if (!vint) return null
  const bits = vint.length * 7
  let value = vint.value
  if (value >= 2 ** (bits - 1)) value -= 2 ** bits
  return { value, length: vint.length }
}

function parseMkvBlock(data) {
  const trackVint = readVint(data, 0)
  if (!trackVint || data.byteLength < trackVint.length + 3) return null
  let offset = trackVint.length
  const timeHigh = data[offset]
  const timeLow = data[offset + 1]
  const relativeTime = (timeHigh << 8 | timeLow) << 16 >> 16
  offset += 2
  const flags = data[offset]
  offset += 1
  const lacing = (flags >> 1) & 0x03

  if (lacing === 0) {
    return { trackNumber: trackVint.value, relativeTime, frames: [data.subarray(offset)] }
  }
  if (offset >= data.byteLength) return null
  const frameCount = data[offset] + 1
  offset += 1

  const frames = []
  if (lacing === 2) {
    const frameSize = Math.floor((data.byteLength - offset) / frameCount)
    for (let i = 0; i < frameCount; i += 1) {
      frames.push(data.subarray(offset + i * frameSize, offset + (i + 1) * frameSize))
    }
    return { trackNumber: trackVint.value, relativeTime, frames }
  }
  if (lacing === 1) {
    const sizes = []
    for (let i = 0; i < frameCount - 1; i += 1) {
      let size = 0
      let byte = 0
      do {
        byte = data[offset]
        offset += 1
        size += byte
      } while (byte === 0xff && offset < data.byteLength)
      sizes.push(size)
    }
    sizes.push(Math.max(0, data.byteLength - offset - sizes.reduce((sum, size) => sum + size, 0)))
    let cursor = offset
    for (const size of sizes) {
      frames.push(data.subarray(cursor, cursor + size))
      cursor += size
    }
    return { trackNumber: trackVint.value, relativeTime, frames }
  }
  // EBML lacing: first size is a plain VINT, the rest are signed deltas.
  const first = readVint(data, offset)
  if (!first) return null
  offset += first.length
  const sizes = [first.value]
  for (let i = 1; i < frameCount; i += 1) {
    const delta = readSignedVint(data, offset)
    if (!delta) return null
    offset += delta.length
    sizes.push(sizes[i - 1] + delta.value)
  }
  let cursor = offset
  for (const size of sizes) {
    frames.push(data.subarray(cursor, Math.min(data.byteLength, cursor + size)))
    cursor += Math.max(0, size)
  }
  return { trackNumber: trackVint.value, relativeTime, frames }
}

function subtitleKindFromCodec(codecId) {
  if (codecId === 'S_TEXT/UTF8') return 'srt'
  if (codecId === 'S_TEXT/ASS' || codecId === 'S_TEXT/SSA') return 'ass'
  if (codecId === 'S_TEXT/WEBVTT') return 'vtt'
  if (MKV_IMAGE_CODECS.has(codecId)) return 'image'
  return null
}

function subtitlePayloadToCue(kind, payload) {
  if (kind === 'srt') {
    let text = decodeUtf8(payload)
    const durationMatch = /^\[(?:duration|delay)[:=]\s*([\d.]+)\]\s*/i.exec(text)
    let duration = null
    if (durationMatch) {
      duration = Number(durationMatch[1])
      text = text.slice(durationMatch[0].length)
    }
    text = cleanCueText(text)
    if (!text) return null
    return { text, duration }
  }
  if (kind === 'ass') {
    return assPayloadToCue(decodeUtf8(payload))
  }
  if (kind === 'vtt') {
    const text = decodeUtf8(payload)
      .split('\n')
      .filter((line) => !/^(?:WEBVTT|NOTE|STYLE|Region:)/i.test(line.trim()))
      .join('\n')
    return { text: cleanCueText(text), duration: null }
  }
  return null
}

// ---------------------------------------------------------------------------
// Matroska / WebM
// ---------------------------------------------------------------------------

const MKV_ELEMENT_NAMES = new Map([
  [0x1a45dfa3, 'EBML'],
  [0x18538067, 'Segment'],
  [0x1549a966, 'Info'],
  [0x2ad7b1, 'TimecodeScale'],
  [0x1654ae6b, 'Tracks'],
  [0xae, 'TrackEntry'],
  [0xd7, 'TrackNumber'],
  [0x83, 'TrackType'],
  [0x88, 'FlagDefault'],
  [0x9c, 'FlagLacing'],
  [0x86, 'CodecID'],
  [0x536e, 'Name'],
  [0x22b59c, 'Language'],
  [0x22b59d, 'LanguageIETF'],
  [0x1f43b675, 'Cluster'],
  [0xe7, 'Timecode'],
  [0xa3, 'SimpleBlock'],
  [0xa0, 'BlockGroup'],
  [0xa1, 'Block'],
  [0x9b, 'BlockDuration'],
])

const MKV_CONTAINER_IDS = new Set([
  0x1a45dfa3, 0x18538067, 0x1549a966, 0x1654ae6b, 0xae, 0x1f43b675, 0xa0,
])

// Large index/metadata containers whose children we never need; their whole
// payload is skipped when the size is known.
const MKV_SKIPPABLE_IDS = new Set([
  0x1c53bb6b, // Cues
  0x1941a469, // Attachments
  0x1043a770, // Chapters
  0x1254c367, // Tags
])

const MKV_UINT_NAMES = new Set(['TimecodeScale', 'TrackNumber', 'TrackType', 'FlagDefault', 'Timecode', 'BlockDuration'])
const MKV_STRING_NAMES = new Set(['CodecID', 'Name', 'Language', 'LanguageIETF'])

// Minimal sequential EBML walker. It buffers only the element currently
// spanning a chunk boundary and emits flat events:
// { kind: 'start' | 'tag' | 'end', name, value?, data? }.
function createEbmlWalker() {
  let pending = null
  let pendingStart = 0
  let skipUntilAbs = null
  const openContainers = []

  const closeContainersUntil = (events, absoluteOffset) => {
    while (openContainers.length > 0) {
      const top = openContainers[openContainers.length - 1]
      if (top.endOffset == null || absoluteOffset < top.endOffset) break
      openContainers.pop()
      events.push({ kind: 'end', name: top.name })
    }
  }

  function feed(chunk, chunkStart) {
    const events = []
    let merged = chunk
    let mergedStart = chunkStart
    if (pending) {
      merged = new Uint8Array(pending.length + chunk.length)
      merged.set(pending)
      merged.set(chunk, pending.length)
      mergedStart = pendingStart
      pending = null
    }
    let offset = 0
    while (true) {
      if (skipUntilAbs != null) {
        if (mergedStart + merged.length <= skipUntilAbs) {
          offset = merged.length
        } else {
          offset = skipUntilAbs - mergedStart
          skipUntilAbs = null
        }
      }
      if (offset >= merged.length) {
        pendingStart = mergedStart + merged.length
        return events
      }
      closeContainersUntil(events, mergedStart + offset)
      if (merged.length - offset < 2) break
      // Element IDs keep their marker bit; its position gives the length.
      const firstByte = merged[offset]
      let idLength = 1
      let idMarker = 0x80
      while (idLength <= 4 && !(firstByte & idMarker)) {
        idMarker >>= 1
        idLength += 1
      }
      if (merged.length - offset < idLength + 1) break
      let elementId = 0
      for (let i = 0; i < idLength; i += 1) elementId = elementId * 256 + merged[offset + i]
      // Peek the size vint length before reading it so chunk boundaries that
      // fall inside the header are buffered correctly.
      const sizeFirst = merged[offset + idLength]
      if (sizeFirst === undefined) break
      let sizeLength = 1
      let sizeMarker = 0x80
      while (sizeLength <= 8 && !(sizeFirst & sizeMarker)) {
        sizeMarker >>= 1
        sizeLength += 1
      }
      if (merged.length - offset < idLength + sizeLength) break
      const sizeVint = readVint(merged, offset + idLength)
      if (!sizeVint) break
      const isContainer = MKV_CONTAINER_IDS.has(elementId)
      if (sizeVint.isUnknown && !isContainer) break
      const headerLength = idLength + sizeVint.length
      const elementEnd = sizeVint.isUnknown
        ? null
        : mergedStart + offset + headerLength + sizeVint.value

      if (isContainer) {
        events.push({ kind: 'start', name: MKV_ELEMENT_NAMES.get(elementId) })
        openContainers.push({ id: elementId, name: MKV_ELEMENT_NAMES.get(elementId), endOffset: elementEnd })
        offset += headerLength
      } else if (MKV_SKIPPABLE_IDS.has(elementId)) {
        if (elementEnd > mergedStart + merged.length) {
          skipUntilAbs = elementEnd
          offset = merged.length
        } else {
          offset += headerLength + sizeVint.value
        }
      } else if (elementEnd > mergedStart + merged.length) {
        break // payload spans the chunk boundary; wait for more bytes
      } else {
        const payload = merged.subarray(offset + headerLength, offset + headerLength + sizeVint.value)
        const event = { kind: 'tag', name: MKV_ELEMENT_NAMES.get(elementId) || null, type: 'b', value: null, data: payload }
        if (event.name && MKV_UINT_NAMES.has(event.name)) {
          event.type = 'u'
          let value = 0
          for (let i = 0; i < payload.length; i += 1) value = value * 256 + payload[i]
          event.value = value
        } else if (event.name && MKV_STRING_NAMES.has(event.name)) {
          event.type = '8'
          event.value = decodeUtf8(payload)
        }
        events.push(event)
        offset += headerLength + sizeVint.value
      }
    }
    pending = merged.subarray(offset)
    pendingStart = mergedStart + offset
    return events
  }

  function end() {
    const events = []
    while (openContainers.length > 0) {
      events.push({ kind: 'end', name: MKV_ELEMENT_NAMES.get(openContainers.pop().id) || null })
    }
    return events
  }

  return { feed, end }
}

// Scans the file sequentially through small slices, so multi-GB files never
// have more than one chunk in memory. Cues are streamed to onCues as they are
// found.
export async function readMatroskaSubtitles(file, callbacks, cancelRef) {
  const { onTracks, onCues, onDone } = callbacks
  const walker = createEbmlWalker()
  const timecodeScaleRef = { value: 1_000_000 }
  const tracksByNumber = new Map()
  const tracksById = new Map()
  const subtitleNumbers = new Set()
  let currentTrackEntry = null
  let clusterTime = null
  let insideBlockGroup = false
  let pendingBlock = null
  let tracksEmitted = false
  let previousCueByTrack = new Map()

  // Cue end times can be corrected after a cue is already on the video, so
  // adjustments go through the live VTTCue when the orchestrator attached one.
  const setCueEnd = (cue, end) => {
    cue.end = end
    if (cue.__vtt) cue.__vtt.endTime = end
  }

  const flushPendingCue = (trackKey, nextStart = null) => {
    const pending = previousCueByTrack.get(trackKey)
    previousCueByTrack.delete(trackKey)
    if (!pending) return
    if (nextStart != null) setCueEnd(pending.cue, Math.max(pending.cue.start + 0.4, Math.min(nextStart, pending.cue.end)))
  }

  const handleBlock = (data) => {
    if (!clusterTime && clusterTime !== 0) return
    const block = parseMkvBlock(data)
    if (!block || !subtitleNumbers.has(block.trackNumber)) return
    const track = tracksByNumber.get(block.trackNumber)
    if (!track) return
    const startSeconds = (clusterTime + block.relativeTime) * timecodeScaleRef.value / 1e9
    const cues = []
    block.frames.forEach((frame) => {
      const parsed = subtitlePayloadToCue(track.kind, frame)
      if (!parsed || !parsed.text) return
      const usePayloadTiming = track.kind === 'ass' && parsed.start != null && parsed.end != null
      const start = usePayloadTiming ? parsed.start : startSeconds
      const end = usePayloadTiming ? parsed.end : (parsed.duration != null ? start + parsed.duration : start + 3)
      cues.push({ start, end, text: parsed.text })
    })
    cues.forEach((cue) => {
      flushPendingCue(block.trackNumber, cue.start)
      previousCueByTrack.set(block.trackNumber, { cue })
      onCues(track, [cue])
    })
  }

  const handleEvent = ({ kind, name, value, data }) => {
    if (kind === 'tag') {
      if (name === 'TimecodeScale') timecodeScaleRef.value = value || 1_000_000
      else if (name === 'Timecode') clusterTime = value
      else if (name === 'TrackNumber' && currentTrackEntry) currentTrackEntry.number = value
      else if (name === 'TrackType' && currentTrackEntry) currentTrackEntry.type = value
      else if (name === 'CodecID' && currentTrackEntry) currentTrackEntry.codecId = String(value).trim()
      else if (name === 'Name' && currentTrackEntry) currentTrackEntry.name = String(value)
      else if (name === 'Language' && currentTrackEntry) currentTrackEntry.language = String(value)
      else if (name === 'LanguageIETF' && currentTrackEntry) currentTrackEntry.languageIetf = String(value)
      else if (name === 'FlagDefault' && currentTrackEntry) currentTrackEntry.isDefault = value === 1
      else if (name === 'BlockDuration' && pendingBlock) pendingBlock.durationValue = value
      else if (name === 'SimpleBlock') handleBlock(data)
      else if (name === 'Block' && insideBlockGroup) handleBlock(data)
      return
    }
    if (kind === 'start') {
      if (name === 'TrackEntry') currentTrackEntry = { isDefault: false }
      else if (name === 'BlockGroup') {
        insideBlockGroup = true
        pendingBlock = null
      } else if (name === 'Cluster') clusterTime = null
      return
    }
    if (kind === 'end') {
      if (name === 'TrackEntry') {
        const entry = currentTrackEntry
        currentTrackEntry = null
        if (!entry || entry.type !== 0x11) return
        const kind = subtitleKindFromCodec(entry.codecId)
        const id = `mkv-sub-${tracksById.size}`
        const track = {
          id,
          number: entry.number,
          kind,
          name: entry.name || null,
          language: entry.languageIetf || entry.language || null,
          isDefault: Boolean(entry.isDefault),
          supported: kind != null && kind !== 'image',
        }
        tracksById.set(id, track)
        if (entry.number != null) {
          tracksByNumber.set(entry.number, track)
          subtitleNumbers.add(entry.number)
        }
      } else if (name === 'BlockGroup') {
        insideBlockGroup = false
        if (pendingBlock?.durationValue != null) {
          const pending = previousCueByTrack.get(pendingBlock.trackNumber)
          if (pending) {
            const durationSeconds = pendingBlock.durationValue * timecodeScaleRef.value / 1e9
            const baseSeconds = (clusterTime ?? 0) * timecodeScaleRef.value / 1e9
            setCueEnd(pending.cue, Math.max(pending.cue.start + 0.2, baseSeconds + durationSeconds))
          }
        }
        pendingBlock = null
      } else if (name === 'Tracks' && !tracksEmitted) {
        tracksEmitted = true
        emitTracks()
      }
    }
  }

  const emitTracks = () => {
    const listed = [...tracksById.values()]
    if (listed.length === 0) return
    onTracks(listed.map((track) => ({
      id: track.id,
      containerTrack: track,
      label: track.name,
      language: track.language,
      isDefault: track.isDefault,
      supported: track.supported,
      note: track.supported ? null : 'Image-based subtitles are not supported.',
    })))
  }

  try {
    for (let offset = 0; offset < file.size; offset += MKV_SAMPLE_CHUNK_BYTES) {
      if (isCancelRequested(cancelRef)) return
      const buffer = await file.slice(offset, offset + MKV_SAMPLE_CHUNK_BYTES).arrayBuffer()
      if (isCancelRequested(cancelRef)) return
      walker.feed(new Uint8Array(buffer), offset).forEach(handleEvent)
      // Yield to the event loop so scanning never blocks playback or sync.
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    walker.end().forEach(handleEvent)
  } catch (scanError) {
    // Partial scan results are still usable; only a failure before anything
    // was parsed is reported to the user.
    if (tracksById.size === 0 && !tracksEmitted) throw scanError
  }
  previousCueByTrack.clear()
  onDone?.()
}

// Container dispatch
// ---------------------------------------------------------------------------

export function subtitleLabelFor(track) {
  const languageName = languageDisplayName(track.language)
  const base = track.label?.trim() || languageName || null
  if (!base) return null
  return base
}

export async function readEmbeddedSubtitles(file, fileName, callbacks, cancelRef) {
  const lowerName = String(fileName || '').toLowerCase()
  let kind = null
  if (/\.(mp4|m4v|mov|m4a|mp4v)$/.test(lowerName)) kind = 'mp4'
  else if (/\.(mkv|webm|mka|mk3d)$/.test(lowerName)) kind = 'matroska'
  if (!kind) {
    const probe = new Uint8Array(await file.slice(0, 12).arrayBuffer())
    if (probe.length >= 8 && decodeUtf8(probe.slice(4, 8)) === 'ftyp') kind = 'mp4'
    else if (probe[0] === 0x1a && probe[1] === 0x45 && probe[2] === 0xdf && probe[3] === 0xa3) kind = 'matroska'
  }
  if (kind === 'mp4') return readMp4Subtitles(file, callbacks, cancelRef)
  if (kind === 'matroska') return readMatroskaSubtitles(file, callbacks, cancelRef)
  return null
}

export { normalizeLanguage, languageDisplayName }
