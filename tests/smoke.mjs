import { chromium, webkit } from 'playwright-core'
import fs from 'node:fs'
import { loadEditor, readSave } from './editor.mjs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { zipSync, unzipSync } from 'fflate'
import { parseMidi } from 'midi-file'
const wk = !!process.env.WEBKIT,
  dir = process.env.FIXTURES
const browser = await (wk ? webkit : chromium).launch({
  headless: true,
  executablePath: wk ? process.env.WEBKIT : process.env.CHROME || '/usr/bin/chromium',
  args: wk
    ? []
    : ['--no-sandbox', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required'],
})
const p = await browser.newPage({ viewport: { width: 1280, height: 800 } })
const problems = []
p.on('pageerror', (e) => {
  problems.push(e.message)
  console.error(e)
})
p.setDefaultTimeout(6500)
const loc = (s) => p.locator(s),
  click = async (s) => loc(s).first().click(),
  btn = (s) => p.getByRole('button', { name: s, exact: true }).first().click()
async function upload(payload) {
  await loc('input[type=file]').setInputFiles(payload)
  if (await p.getByText('Discard changes and continue').count()) await btn('Discard changes and continue')
  await loc('.loading').waitFor({ state: 'hidden' })
}
async function saveFile(action) {
  await action()
  return readSave(p)
}
function wave() {
  const b = Buffer.alloc(44 + 22050 * 2)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(22050, 24)
  b.writeUInt32LE(44100, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(b.length - 44, 40)
  for (let i = 0; i < 22050; i++)
    b.writeInt16LE(Math.round(Math.sin((440 * Math.PI * 2 * i) / 22050) * 14336), 44 + i * 2)
  return b
}
try {
  await p.addInitScript(() => {
    window.framesDrawn = 0
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (fn) =>
      raf((t) => {
        window.framesDrawn++
        fn(t)
      })
  })
  await loadEditor(p, wk)
  await loc('.play').waitFor()
  await p.waitForTimeout(500)
  const memory = await p.evaluate(() => ({
    heap: performance.memory?.usedJSHeapSize,
    raf: window.framesDrawn,
    dom: document.getElementsByTagName('*').length,
  }))
  await p.waitForTimeout(350)
  console.log('Idle', memory, 'additional frames', (await p.evaluate(() => window.framesDrawn)) - memory.raf)
  assert.equal(await loc('.clip').count(), 38)
  await click('.play')
  await p.waitForTimeout(760)
  console.log('Transport', await loc('#clock').textContent())
  if (!wk) assert.notEqual(await loc('#clock').textContent(), '001:01:000')
  await click('.stop')
  await loc('.clip').first().dblclick()
  await loc('.note').first().waitFor({ state: 'attached' })
  const count = await loc('.note').count()
  const row = loc('.keyrow').nth(64)
  await row.click({ position: { x: 102, y: 6 } })
  assert.equal(await loc('.note').count(), count + 1)
  await p.keyboard.press('Control+z')
  assert.equal(await loc('.note').count(), count)
  await p.keyboard.press('Control+p')
  await click('.step')
  await btn('To playlist')
  assert.equal(await loc('.clip').count(), 39)
  await btn('Mixer')
  await click('.slot button:nth-child(2)')
  await loc('.eq-graph').waitFor()
  await btn('Effects rack')
  await btn('Settings')
  await btn('Blood Moon')
  assert.equal(await loc('.studio').getAttribute('data-theme'), 'Blood Moon')
  await btn('Obsidian')
  await btn('Done')
  console.log('Pattern, piano roll, EQ and theme controls passed')
  if (dir) {
    const files = [
      { name: '26.flp', buffer: fs.readFileSync(join(dir, '26.flp')), mimeType: 'application/octet-stream' },
    ]
    await upload(files)
    console.log('Import', await loc('.dialog').innerText())
    await btn('Continue editing')
    assert.equal(await loc('.clip').count(), 8)
    const zipped = zipSync({
      'Song.flp': new Uint8Array(files[0].buffer),
      'Samples/909 Kick.wav': new Uint8Array(wave()),
    })
    await upload({ name: 'Song.zip', buffer: Buffer.from(zipped), mimeType: 'application/zip' })
    assert.ok(!(await loc('.dialog').innerText()).includes('Missing samples'))
    await btn('Continue editing')
    for (const name of ['test.fxp', 'Temp.SerumPreset']) {
      await upload({ name, mimeType: 'application/octet-stream', buffer: fs.readFileSync(join(dir, name)) })
      await loc('.editor .osc').first().waitFor()
    }
    console.log('FLP, zipped sample matching, Serum 1 and 2 passed')
  }
  await upload({
    name: 'Init.vital',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ preset_name: 'My Pad', settings: { osc_1_on: 1, env_1_attack: 0.2 } }),
    ),
  })
  assert.match(await loc('.editor').innerText(), /My Pad/)
  const audio = wave()
  await p.evaluate((b) => {
    const f = new File([Uint8Array.from(atob(b), (ch) => ch.charCodeAt(0))], 'Tone.wav', {
      type: 'audio/wav',
    })
    const transfer = new DataTransfer()
    transfer.items.add(f)
    document
      .querySelector('.studio')
      .dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }))
  }, audio.toString('base64'))
  await loc('.clip.audio .clip-name').filter({ hasText: 'Tone' }).waitFor()
  await btn('Reverse')
  const saved = await saveFile(() => p.keyboard.press('Control+s'))
  const pack = unzipSync(saved.buffer)
  const { song, assets } = JSON.parse(new TextDecoder().decode(pack['project.json']))
  assert.ok(song.tracks.some((t) => t.patch?.name === 'My Pad'))
  assert.ok(song.clips.some((c) => c.reverse))
  assert.ok(Object.keys(assets).length > 0)
  await upload(saved)
  assert.equal(await loc('.clip.audio .clip-name').filter({ hasText: 'Tone' }).count(), 1)
  console.log('Vital, audio drop, save and reopen passed', saved.buffer.length)
  await btn('Export')
  await btn('MIDI')
  const mid = await saveFile(() => btn('Export MIDI'))
  const m = parseMidi(mid.buffer)
  assert.ok(m.tracks.length >= 2)
  await btn('Export')
  const wav = await saveFile(() => btn('Export WAV'))
  assert.equal(wav.buffer.toString('ascii', 0, 4), 'RIFF')
  assert.ok(wav.buffer.length > 250000 && wav.buffer.subarray(44).some((v) => v !== 0))
  console.log('Verified MIDI and WAV', mid.buffer.length, wav.buffer.length)
  if (dir) fs.writeFileSync(join(dir, 'render-' + (wk ? 'webkit' : 'chromium') + '.wav'), wav.buffer)
  await btn('Export')
  await btn('WAV stems')
  const stems = unzipSync((await saveFile(() => btn('Export stems'))).buffer)
  assert.ok(Object.keys(stems).length >= 2)
  console.log('Stems', Object.keys(stems))
  await upload(mid)
  await btn('Continue editing')
  await upload({ name: 'corrupt.flp', buffer: Buffer.from('INVALID'), mimeType: 'application/octet-stream' })
  await loc('.dialog').waitFor()
  assert.match(await loc('.dialog').innerText(), /Couldn’t finish/)
  await btn('Close')
  assert.equal(problems.length, 0)
  console.log('Smoke test passed')
} catch (e) {
  console.log((await loc('body').innerText()).slice(-500))
  if (dir) await p.screenshot({ path: join(dir, 'failure' + (wk ? 'wk' : '') + '.png') })
  throw e
} finally {
  await browser.close()
}
