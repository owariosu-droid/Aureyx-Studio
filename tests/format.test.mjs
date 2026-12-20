import test from 'node:test'
import assert from 'node:assert/strict'
import { demo, patternSong, barSize, endOf, envelopeAt } from '../src/model.ts'
import { events } from '../src/events.ts'
import { openFLP } from '../src/flp.ts'
import { readPatch } from '../src/presets.ts'
import { sampleData } from '../src/voices.ts'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
const data = (name) => {
  const d = readFileSync(join(process.env.FIXTURES, name))
  return d.buffer.slice(d.byteOffset, d.byteOffset + d.length)
}
test('clip timing and split offsets are non-destructive', () => {
  const s = demo()
  assert.equal(endOf(s), 64)
  assert.equal(barSize(s), 4)
  const c = s.clips[0]
  const p = s.patterns[0]
  assert.equal(events(patternSong(s, p)).length, p.parts[c.track].length)
  const source = events({ ...s, clips: [c] })
  const split = events({
    ...s,
    clips: [
      { ...c, len: 4 },
      { ...c, start: 4, offset: 4, len: 12 },
    ],
  })
  assert.deepEqual(
    split.map((h) => h.at),
    source.map((h) => h.at),
  )
  assert.equal(events({ ...s, clips: [{ ...c, muted: true }] }).length, 0)
})
test('factory loops have finite non-silent audio', () => {
  for (const key of ['choir', 'tail', 'snare', 'kick', 'wind']) {
    const a = sampleData(key)
    assert.ok(a.every(Number.isFinite))
    assert.ok(a.some((x) => x > 0.1))
  }
})
test('bad project files and non-Serum FXP files rejected', () => {
  assert.throws(() => openFLP(new ArrayBuffer(100), 'x.flp'), /header/)
  assert.throws(() => readPatch('piano.fxp', new Uint8Array(555)), /Serum/)
})
test('Vital oscillator, frame and quartic envelope conversion', () => {
  const settings = {
    osc_1_on: 1,
    osc_1_transpose: 12,
    osc_2_on: 0,
    env_1_attack: 0.5,
    wavetables: [
      {
        groups: [
          {
            components: [{ keyframes: [{ position: 0, wave_data: Buffer.alloc(8192).toString('base64') }] }],
          },
        ],
      },
    ],
  }
  const p = readPatch('pad.vital', new TextEncoder().encode(JSON.stringify({ settings })))
  assert.equal(p.name, 'pad')
  assert.equal(p.a, 0.0625)
  assert.equal(p.osc.length, 1)
  assert.equal(p.osc[0].table.length, 256)
  assert.equal(p.osc[0].semis, 12)
})
if (process.env.FIXTURES) {
  test('FL Studio 20 multi-channel and playlist projects', () => {
    const s = openFLP(data('multi.flp'), 'Multi.flp')
    assert.equal(s.bpm, 140)
    assert.equal(s.clips.length, 2)
    assert.equal(events(s)[0].d, 4)
    const project = openFLP(data('example.flp'), 'Test.flp')
    assert.equal(project.bpm, 69.42)
    assert.equal(project.name, 'PyFLP Test FLP')
    assert.equal(project.clips.filter((c) => c.audio).length, 16)
    const broken = data('multi.flp')
    new DataView(broken).setUint32(18, 0, true)
    assert.throws(() => openFLP(broken, 'Truncated.flp'))
  })
  test('FL Studio 25 and 26 playlist decoding', () => {
    const base = openFLP(data('25.flp'), 'Base.flp')
    assert.equal(base.bpm, 120)
    assert.equal(events(base)[0].n.n, 63)
    assert.equal(events(base)[0].d, 0.5)
    assert.equal(base.tracks[0].missing, '909 Kick.wav')
    const s = openFLP(data('26.flp'), 'Four.flp')
    assert.equal(s.clips.length, 8)
    assert.deepEqual(
      s.clips.map((c) => c.start),
      [0, 4, 8, 12, 16, 20, 24, 28],
    )
    assert.equal(events(s).length, 32)
  })
  test('Serum 1 and Serum 2 decoders', () => {
    const a = readPatch('test.fxp', new Uint8Array(data('test.fxp')))
    assert.equal(a.name, '00 init')
    assert.equal(a.osc[0].table.length, 256)
    const b = readPatch('Temp.SerumPreset', new Uint8Array(data('Temp.SerumPreset')))
    assert.equal(b.name, 'temp1')
    assert.equal(b.osc.length, 1)
  })
}

test('volume automation interpolates and holds endpoints on seek', () => {
  const env = [
    { t: 4, v: 0.1 },
    { t: 6, v: 0.9 },
  ]
  assert.equal(envelopeAt(env, 3), 0.1)
  assert.equal(envelopeAt(env, 5), 0.5)
  assert.equal(envelopeAt(env, 8), 0.9)
})
if (process.env.FIXTURES && existsSync(join(process.env.FIXTURES, 'actual.vital')))
  test('Vital line source fixture', () => {
    const preset = readPatch('ba.001.vital', new Uint8Array(data('actual.vital')))
    assert.equal(preset.name, 'ba.001')
    assert.equal(preset.osc[0].table.length, 256)
  })
