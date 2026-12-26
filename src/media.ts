// Linear PCM stays at the source sample rate. Other formats use the system decoder.
export const audioExt = /\.(wav|wave|bwf|mp3|mp2|m4a|flac|ogg|oga|opus|aac|aiff?|aifc|caf|webm|mp4)$/i
export const isAudio = (f: File) => audioExt.test(f.name) || /^audio\/(?!.*midi)/i.test(f.type)
export const formatSize = (bytes: number) =>
  bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.ceil(bytes / 1024) + ' KB'
export const mediaLimit = 510 * 1024 * 1024
export type Media = {
  name: string
  buffer: AudioBuffer
  bytes: Blob
  peaks: Float32Array
  peak: number
  first: number
  last: number
}
export function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Import cancelled', 'AbortError')
}
export const yieldUI = () => new Promise<void>((r) => setTimeout(r, 0))

// Only read as far as needed when matching dragged files against the media pool.
// Compare the entire file before reusing a buffer, even for identical filenames.
export async function sameAudio(a: Blob, b: Blob, signal?: AbortSignal) {
  if (a === b) return true
  if (a.size !== b.size) return false
  let offset = 0
  while (offset < a.size) {
    checkAbort(signal)
    const end = Math.min(a.size, offset + (offset ? 1048576 : 8192))
    const [left, right] = await Promise.all([a, b].map((f) => f.slice(offset, end).arrayBuffer()))
    const words = Math.floor(left.byteLength / 4)
    const u = new Uint32Array(left, 0, words),
      v = new Uint32Array(right, 0, words)
    for (let i = 0; i < words; i++) if (u[i] !== v[i]) return false
    const x = new Uint8Array(left),
      y = new Uint8Array(right)
    for (let i = words * 4; i < x.length; i++) if (x[i] !== y[i]) return false
    offset = end
  }
  return true
}

const fourCC = (d: DataView, i: number) =>
  String.fromCharCode(d.getUint8(i), d.getUint8(i + 1), d.getUint8(i + 2), d.getUint8(i + 3))
type PCM = {
  a: number
  frames: number
  rate: number
  channels: number
  stride: number
  bits: number
  float: boolean
  little: boolean
  unsigned8: boolean
}
function validate(f: PCM, total: number) {
  if (
    !Number.isFinite(f.rate) ||
    f.rate < 8000 ||
    f.rate > 96000 ||
    f.channels < 1 ||
    f.channels > 32 ||
    !(f.float ? [32, 64] : [8, 16, 24, 32]).includes(f.bits) ||
    f.stride !== (f.channels * f.bits) / 8
  )
    return
  if (!Number.isInteger(f.frames) || f.frames <= 0 || f.a + f.frames * f.stride > total)
    throw Error('Incomplete PCM data. Export a fresh copy.')
  return f
}
// AIFF rates use a big-endian 80-bit extended float, including the explicit leading bit.
function interchange(v: DataView, total: number) {
  const type = fourCC(v, 8)
  if (type !== 'AIFF' && type !== 'AIFC') return
  let channels = 0,
    frames = 0,
    rate = 0,
    bits = 0,
    codec = 'NONE'
  for (let i = 12; i + 8 <= v.byteLength;) {
    const id = fourCC(v, i),
      size = v.getUint32(i + 4),
      a = i + 8
    if (id === 'COMM' && size >= 18 && a + 18 <= v.byteLength) {
      channels = v.getUint16(a)
      frames = v.getUint32(a + 2)
      bits = v.getUint16(a + 6)
      const exponent = v.getUint16(a + 8)
      const significand = v.getUint32(a + 10) + v.getUint32(a + 14) / 2 ** 32
      rate = Math.round(significand * 2 ** (exponent - 16383 - 31))
      if (type === 'AIFC') {
        if (size < 22 || a + 22 > v.byteLength) return
        codec = fourCC(v, a + 18).toUpperCase()
        if (!['NONE', 'SOWT', 'TWOS', 'FL32', 'FL64'].includes(codec)) return
      }
    }
    if (id === 'SSND' && size >= 8 && a + 8 <= v.byteLength && channels) {
      const data = a + 8 + v.getUint32(a)
      const stride = channels * (bits / 8)
      if (data + stride * frames > a + size) throw Error('Incomplete AIFF audio data.')
      return validate(
        {
          a: data,
          frames,
          rate,
          channels,
          bits,
          stride,
          float: codec.startsWith('FL'),
          little: codec === 'SOWT',
          unsigned8: false,
        },
        total,
      )
    }
    i = a + size + (size % 2)
  }
}
// CAF chunk sizes are signed 64-bit. A final data chunk may extend to EOF.
function coreAudio(v: DataView, total: number) {
  if (v.getUint16(4) !== 1) return
  let rate = 0,
    stride = 0,
    channels = 0,
    bits = 0,
    flags = 0
  for (let i = 8; i + 12 <= v.byteLength;) {
    const id = fourCC(v, i),
      hi = v.getInt32(i + 4),
      lo = v.getUint32(i + 8),
      a = i + 12
    const size = hi === -1 && lo === 0xffffffff && id === 'data' ? total - a : hi * 4294967296 + lo
    if (size < 0 || size > total - a) throw Error('Incomplete CAF audio data.')
    if (id === 'desc' && size === 32 && a + 32 <= v.byteLength) {
      if (fourCC(v, a + 8) !== 'lpcm' || v.getUint32(a + 20) !== 1) return
      rate = v.getFloat64(a)
      flags = v.getUint32(a + 12)
      stride = v.getUint32(a + 16)
      channels = v.getUint32(a + 24)
      bits = v.getUint32(a + 28)
    }
    if (id === 'data' && stride && size >= 4) {
      return validate(
        {
          a: a + 4,
          frames: (size - 4) / stride,
          rate,
          channels,
          stride,
          bits,
          float: !!(flags & 1),
          little: !!(flags & 2),
          unsigned8: false,
        },
        total,
      )
    }
    i = a + size
  }
}
export function pcmHeader(data: ArrayBuffer, total: number) {
  if (data.byteLength < 12) return
  const view = new DataView(data)
  switch (fourCC(view, 0)) {
    case 'FORM':
      return interchange(view, total)
    case 'caff':
      return coreAudio(view, total)
    case 'RIFF':
      return waveHeader(data, total)
  }
}

export function waveHeader(header: ArrayBuffer, total: number) {
  const v = new DataView(header)
  if (header.byteLength < 12 || fourCC(v, 0) !== 'RIFF' || fourCC(v, 8) !== 'WAVE') return
  let code = 0,
    channels = 0,
    rate = 0,
    stride = 0,
    bits = 0
  for (let i = 12; i + 8 <= header.byteLength;) {
    const name = fourCC(v, i),
      size = v.getUint32(i + 4, true),
      a = i + 8
    if (name === 'fmt ' && size >= 16 && a + 16 <= header.byteLength) {
      code = v.getUint16(a, true)
      if (code === 65534 && size >= 40 && a + 40 <= header.byteLength) code = v.getUint16(a + 24, true)
      channels = v.getUint16(a + 2, true)
      rate = v.getUint32(a + 4, true)
      stride = v.getUint16(a + 12, true)
      bits = v.getUint16(a + 14, true)
    }
    if (name === 'data' && [1, 3].includes(code)) {
      if (!channels || !stride || !size || size + a > total || size % stride)
        throw Error('Incomplete WAV data. Export a fresh PCM copy.')
      if (
        channels > 32 ||
        rate < 8000 ||
        rate > 96000 ||
        stride !== (channels * bits) / 8 ||
        !(code === 1 ? [8, 16, 24, 32] : [32, 64]).includes(bits)
      )
        return
      return validate(
        {
          a,
          frames: size / stride,
          rate,
          channels,
          stride,
          bits,
          float: code === 3,
          little: true,
          unsigned8: true,
        },
        total,
      )
    }
    i = a + size + (size % 2)
  }
}
export function unpackPCM(v: DataView, format: PCM, arrays: Float32Array[], start: number) {
  const { bits, float, stride, channels, little, unsigned8 } = format
  const frames = v.byteLength / stride
  for (let ch = 0; ch < channels; ch++) {
    const dst = arrays[ch]
    for (let i = 0, off = (ch * bits) / 8; i < frames; i++, off += stride) {
      const s = float
        ? bits === 32
          ? v.getFloat32(off, little)
          : v.getFloat64(off, little)
        : bits === 16
          ? v.getInt16(off, little) / 32768
          : bits === 24
            ? ((v.getInt16(off + (little ? 1 : 0), little) << 8) | v.getUint8(off + (little ? 0 : 2))) /
              8388608
            : bits === 32
              ? v.getInt32(off, little) / 2147483648
              : (unsigned8 ? v.getUint8(off) - 128 : v.getInt8(off)) / 128
      dst[start + i] = Number.isFinite(s) ? s : 0
    }
  }
}

export async function analyse(buffer: AudioBuffer, signal?: AbortSignal) {
  const bins = Math.max(32, Math.min(64000, Math.ceil(buffer.duration * 500)))
  const peaks = new Float32Array(bins)
  let peak = 0,
    first = buffer.length,
    last = 0
  const threshold = 0.001 // −60 dBFS across all channels
  const step = Math.max(1, Math.floor((524288 * bins) / buffer.length))
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < bins; i++) {
      let value = 0
      const until = Math.floor(((i + 1) * data.length) / bins)
      for (let j = Math.floor((i * data.length) / bins); j < until; j++) {
        const s = Math.abs(data[j])
        if (s > value) value = s
        if (s > threshold) {
          if (j < first) first = j
          if (j >= last) last = j + 1
        }
      }
      if (value > peaks[i]) peaks[i] = value
      if (value > peak) peak = value
      if ((i + 1) % step === 0) {
        await yieldUI()
        checkAbort(signal)
      }
    }
  }
  if (peak > 0) for (let j = 0; j < bins; j++) peaks[j] /= peak
  return { peak, peaks, first, last }
}

export async function readAudio(
  name: string,
  bytes: Blob,
  decode: (b: ArrayBuffer) => Promise<AudioBuffer>,
  signal?: AbortSignal,
): Promise<Media> {
  if (!bytes.size) throw Error('The file is empty.')
  if (bytes.size > mediaLimit) throw Error('Exceeds the 510 MB project media limit. Split the file first.')
  checkAbort(signal)
  const header = pcmHeader(await bytes.slice(0, 65536).arrayBuffer(), bytes.size)
  let buffer: AudioBuffer
  if (header) {
    const { a, frames, channels, rate, stride } = header
    if (frames * channels * 4 > 768 * 1024 * 1024)
      throw Error('This recording needs over 768 MB decoded. Split it into shorter takes.')
    buffer = new AudioBuffer({ length: frames, numberOfChannels: channels, sampleRate: rate })
    const arrays = Array.from({ length: channels }, (_, i) => buffer.getChannelData(i))
    const chunk = Math.floor(1048576 / stride)
    for (let start = 0; start < frames; start += chunk) {
      checkAbort(signal)
      const data = await bytes
        .slice(a + start * stride, a + Math.min(start + chunk, frames) * stride)
        .arrayBuffer()
      unpackPCM(new DataView(data), header, arrays, start)
    }
  } else {
    const data = await bytes.arrayBuffer()
    checkAbort(signal)
    try {
      buffer = await decode(data)
    } catch {
      throw Error('Unable to decode. Try a PCM WAV or AIFF copy.')
    }
  }
  checkAbort(signal)
  if (!buffer.length) throw Error('No audio frames found.')
  return { name, bytes, buffer, ...(await analyse(buffer, signal)) }
}

export async function droppedFiles(transfer: DataTransfer, signal?: AbortSignal) {
  const entries = Array.from(transfer.items || [], (entry) => entry.webkitGetAsEntry?.() || null)
  if (!entries.some((e) => e?.isDirectory)) return Array.from(transfer.files)
  const files: File[] = []
  async function visit(e: FileSystemEntry): Promise<void> {
    checkAbort(signal)
    if (e.name.startsWith('.') || e.name === '__MACOSX') return
    if (e.isFile) {
      const f = await new Promise<File>((ok, fail) => (e as FileSystemFileEntry).file(ok, fail))
      files.push(f)
    } else if (e.isDirectory) {
      const reader = (e as FileSystemDirectoryEntry).createReader()
      while (true) {
        const batch = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail))
        if (!batch.length) break
        for (const item of batch) await visit(item)
      }
    }
  }
  const direct = Array.from(transfer.items, (entry) => entry.getAsFile())
  for (const [i, e] of entries.entries())
    if (e) await visit(e)
    else if (direct[i]) files.push(direct[i]!)
  return files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}
