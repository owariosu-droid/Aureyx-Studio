import test from 'node:test'
import assert from 'node:assert/strict'
import { pcmHeader, waveHeader, unpackPCM, analyse, sameAudio } from '../src/media.ts'
import { demo, clip, note, blank } from '../src/model.ts'
import { score, events } from '../src/events.ts'
import { placeAudio } from '../src/importAudio.ts'

function samples(bits, floating, numbers) {
  const stride = bits / 8
  const bytes = Buffer.alloc(44 + numbers.length * stride)
  bytes.write('RIFF')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(floating ? 3 : 1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(48000, 24)
  bytes.writeUInt32LE(48000 * stride, 28)
  bytes.writeUInt16LE(stride, 32)
  bytes.writeUInt16LE(bits, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(numbers.length * stride, 40)
  numbers.forEach((n, i) => {
    const offset = 44 + i * stride
    if (floating) {
      if (bits === 32) bytes.writeFloatLE(n, offset)
      else bytes.writeDoubleLE(n, offset)
    } else if (bits === 8) bytes.writeUInt8(n * 128 + 128, offset)
    else bytes.writeIntLE(n * 2 ** (bits - 1), offset, stride)
  })
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}
test('WAV integer and floating-point samples preserve amplitude and sample rate', () => {
  const seq = [-1, -0.5, -0.125, 0, 0.125, 0.5, 0.875]
  for (const [bits, floating] of [
    [8, false],
    [16, false],
    [24, false],
    [32, false],
    [32, true],
    [64, true],
  ]) {
    const bytes = samples(bits, floating, seq),
      info = waveHeader(bytes, bytes.byteLength)
    assert.equal(info.frames, seq.length)
    assert.equal(info.rate, 48000)
    const data = new Float32Array(seq.length)
    unpackPCM(new DataView(bytes, 44), info, [data], 0)
    assert.deepEqual(Array.from(data), seq)
    assert.throws(() => waveHeader(bytes, bytes.byteLength - 1), /Incomplete/)
  }
})
test('PCM non-finite input is silenced and stereo peak includes right channel', async () => {
  const data = samples(32, true, [NaN, 0.5, Infinity]),
    info = waveHeader(data, data.byteLength)
  const right = new Float32Array(3)
  unpackPCM(new DataView(data, 44), info, [right], 0)
  assert.deepEqual([...right], [0, 0.5, 0])
  const { peak, peaks, first, last } = await analyse({
    length: 3,
    numberOfChannels: 2,
    duration: 3 / 48000,
    getChannelData: (ch) => (ch ? right : new Float32Array(3)),
  })
  assert.equal(peak, 0.5)
  assert.equal(Math.max(...peaks), 1)
  assert.equal(first, 1)
  assert.equal(last, 2)
})
test('duplicate detection checks the final byte and supports cancellation', async () => {
  const a = new Uint8Array(1100003),
    first = new Blob([a])
  assert(await sameAudio(first, new Blob([a])))
  a[a.length - 1] = 1
  assert(!(await sameAudio(first, new Blob([a]))))
  const c = new AbortController()
  c.abort()
  await assert.rejects(sameAudio(first, new Blob([a]), c.signal), /cancelled/)
})
test('range scheduling and full export agree across seeks and repeated boundaries', () => {
  const s = demo(),
    collect = score(s),
    all = events(s)
  const emitted = []
  for (let i = 0; i < 512; i++) {
    const a = i / 8,
      b = a + 1 / 8
    assert.deepEqual(
      collect(a, b),
      all.filter((h) => h.at < b && h.at + h.d > a),
    )
    emitted.push(...collect(a, b, false))
  }
  assert.deepEqual(emitted, all)
  const long = blank(),
    t = long.tracks[0],
    p = long.patterns[0]
  p.parts[t.id] = [note(0, 60, 3), note(2, 64, 1)]
  long.clips = [clip(t.id, 0, 4, p.id), clip(t.id, 4, 4, p.id)]
  const seek = score(long)
  assert.equal(seek(1, 2).length, 1)
  assert.equal(seek(1, 2, false).length, 0)
  assert.equal(seek(2, 3).length, 2)
  assert.equal(seek(2, 3, false).length, 1)
  assert.equal(seek(4, 4.1)[0].at, 4)
})
test('stack and sequence use a fixed anchor and relinks leave the playhead untouched', () => {
  for (const mode of ['stack', 'sequence']) {
    const s = blank(),
      lane = s.tracks[0]
    s.tracks[1].missing = 'Hat.wav'
    const inputs = [1, 2, 3].map((n) => ({
      id: String(n),
      m: { buffer: { duration: n } },
      name: n + '.wav',
      matches: n === 2 ? [s.tracks[1].id] : [],
    }))
    const { clips, linked } = placeAudio(s, inputs, { track: lane.id, start: 8 }, mode)
    assert.equal(clips.length, 2)
    assert.equal(linked, 1)
    assert.equal(s.tracks[1].sample, '2')
    assert.equal(clips[0].track, lane.id)
    assert.equal(clips[0].start, 8)
    assert.equal(clips[1].start, mode === 'stack' ? 8 : 8 + 128 / 60)
    assert.equal(clips[1].track === lane.id, mode === 'sequence')
  }
})

test('AIFF and CAF signed big-endian PCM with exact 44.1 kHz frame counts', () => {
  const aiff = Buffer.alloc(60)
  aiff.write('FORM')
  aiff.writeUInt32BE(52, 4)
  aiff.write('AIFFCOMM', 8)
  aiff.writeUInt32BE(18, 16)
  aiff.writeUInt16BE(1, 20)
  aiff.writeUInt32BE(2, 22)
  aiff.writeUInt16BE(24, 26)
  aiff.writeUInt16BE(0x400e, 28)
  aiff.writeUInt16BE(0xac44, 30)
  aiff.write('SSND', 38)
  aiff.writeUInt32BE(14, 42)
  const caf = Buffer.alloc(74)
  caf.write('caff')
  caf.writeUInt16BE(1, 4)
  caf.write('desc', 8)
  caf.writeUInt32BE(32, 16)
  caf.writeDoubleBE(44100, 20)
  caf.write('lpcm', 28)
  caf.writeUInt32BE(3, 36)
  caf.writeUInt32BE(1, 40)
  caf.writeUInt32BE(1, 44)
  caf.writeUInt32BE(24, 48)
  caf.write('data', 52)
  caf.writeUInt32BE(10, 60)
  for (const f of [aiff, caf]) {
    f.writeIntBE(-4194304, f.length - 6, 3)
    f.writeIntBE(2097152, f.length - 3, 3)
    const info = pcmHeader(f.buffer, f.length)
    assert.equal(info.rate, 44100)
    assert.equal(info.frames, 2)
    const data = new Float32Array(2)
    unpackPCM(new DataView(f.buffer, info.a), info, [data], 0)
    assert.deepEqual([...data], [-0.5, 0.25])
  }
})
