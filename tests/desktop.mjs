import { chromium, webkit } from 'playwright-core'
import assert from 'node:assert/strict'
import { unzipSync, zipSync, strFromU8 } from 'fflate'
import { loadEditor, readSave } from './editor.mjs'
const wk = process.env.WEBKIT
const app = await (wk ? webkit : chromium).launch({
  executablePath: wk || process.env.CHROME || '/usr/bin/chromium',
  args: wk ? [] : ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
})
const page = await app.newPage({ viewport: { width: 1280, height: 800 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.setDefaultTimeout(6500)
const loc = (s) => page.locator(s),
  btn = (name) => page.getByRole('button', { name, exact: true }).first().click()
const press = (key) => page.keyboard.press(key)
const settled = () => loc('.loading').waitFor({ state: 'hidden' })
const payload = (name, buffer) => ({ name, buffer, mimeType: 'application/octet-stream' })
const send = async (files) => {
  await loc('input[type=file]').setInputFiles(files)
  await settled()
}
function tone(value = 8192, seconds = 1) {
  const count = 48000 * seconds
  const b = Buffer.alloc(44 + count * 4)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(2, 22)
  b.writeUInt32LE(48000, 24)
  b.writeUInt32LE(192000, 28)
  b.writeUInt16LE(4, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(count * 4, 40)
  // Right-channel test pulses with exactly 100 ms of silence at either end.
  b.writeInt16LE(value, 46 + 4800 * 4)
  b.writeInt16LE(-value, 46 + (count - 4801) * 4)
  return b
}
const save = async (key = 'Control+s', kind = 'save:') => {
  await press(key)
  await page.waitForFunction(() => window.calls.includes('finish'))
  assert(await page.evaluate((k) => window.calls.some((c) => c.startsWith(k)), kind))
  const file = await readSave(page)
  const zip = unzipSync(file.buffer)
  return { file, zip, ...JSON.parse(strFromU8(zip['project.json'])) }
}
try {
  await loadEditor(page, !!wk)
  await loc('.play').waitFor()
  await press('Control+f')
  await page.getByPlaceholder('Search actions, tracks or markers…').fill('marker verse')
  await press('Enter')
  await page.waitForFunction(() => document.querySelector('#clock').textContent.startsWith('005:'))
  await press('Home')
  await loc('.clip').first().click()
  await loc('.clip')
    .nth(1)
    .click({ modifiers: ['Shift'] })
  assert.equal(await loc('.clip.focused').count(), 2)
  await press('Control+d')
  assert.equal(await loc('.clip').count(), 40)
  await press('Control+z')
  assert.equal(await loc('.clip').count(), 38)
  await press('Control+a')
  assert.equal(await loc('.clip.focused').count(), 38)
  await press('Escape')
  await press('Control+n')
  await loc('.step').first().waitFor()
  const a = tone(),
    b = tone(16384)
  await send([
    payload('Stem 10.wav', a),
    payload('Stem 2.WAV', b),
    payload('Stem copy.wav', a),
    payload('Broken.mp3', Buffer.alloc(0)),
  ])
  await btn('Sort by name')
  assert.match(await loc('.queued-file').nth(1).innerText(), /Stem 2/)
  if (process.env.CAPTURE) await page.screenshot({ path: 'mac/build/Import.png' })
  await btn('Import 4 files')
  await loc('.import-error').waitFor()
  assert.match(await loc('.dialog').innerText(), /3 audio clips added · 1 reused/)
  assert.match(await loc('.import-error').innerText(), /Broken.mp3/)
  await btn('Done')
  assert.equal(await loc('.clip.focused').count(), 3)
  await press('Control+z')
  assert.equal(await loc('.clip').count(), 0)
  await press('Control+Shift+z')
  await loc('.clip').first().waitFor()
  const first = await save()
  assert.equal(Object.keys(first.assets).length, 2)
  assert.equal(first.song.tracks.length, 7)
  assert.deepEqual(
    first.song.clips.map((c) => c.start),
    [0, 0, 0],
  )
  assert.equal(first.song.clips[1].audio, first.song.clips[2].audio)
  await loc('.clip').first().dblclick()
  assert.match(await loc('.editor').innerText(), /48 kHz · Stereo/)
  assert.match(await loc('.editor').innerText(), /−?[-]?6.0 dBFS/)
  await btn('Trim silence')
  await btn('Normalize')
  const edited = await save('Control+s', 'quick:')
  const c = edited.song.clips[0]
  assert(Math.abs((c.len * 60) / 128 - 0.8) < 0.0001)
  assert(Math.abs((c.start * 60) / 128 - 0.1) < 0.0001)
  assert(c.gain > 1.7 && c.gain < 1.8)
  await save('Control+Shift+s')
  await send(edited.file)
  await loc('.clip').first().waitFor()
  const zip = zipSync({ 'Folder/Lead.wav': a, 'Folder/Pulse.wav': b, '__MACOSX/._Lead.wav': a })
  await send(payload('Bounces.zip', Buffer.from(zip)))
  await btn('Consecutive clips')
  await btn('Import 2 files')
  await settled()
  await page.getByText('2 selected', { exact: true }).waitFor()
  await press('ArrowRight')
  await press('Control+l')
  const seq = await save()
  const [x, y] = seq.song.clips.slice(-2)
  assert.equal(x.track, y.track)
  assert.equal(x.start, 0.25)
  assert.equal(x.start + x.len, y.start)
  assert.deepEqual(seq.song.loop, [x.start, y.start + y.len])
  assert.equal(Object.keys(seq.assets).length, 2)
  await send([payload('one.wav', a), payload('two.wav', b)])
  await btn('Close')
  assert.equal(await loc('.clip').count(), 5)
  await send(Array.from({ length: 60 }, (_, i) => payload('Cancelled ' + i + '.wav', a)))
  await btn('Import 60 files')
  await btn('Cancel')
  await settled()
  assert.equal(await loc('.clip').count(), 5)
  await press('Control+f')
  await page.getByPlaceholder('Search actions, tracks or markers…').fill('project info')
  await press('Enter')
  assert.match(await loc('.dialog').innerText(), /Decoded audio/)
  await btn('Continue editing')
  assert.deepEqual(errors, [])
  console.log(
    'Desktop actions, stereo PCM, batch placement, deduplication, ZIP, cancellation, clip edits, save modes and reopen passed',
  )
} catch (e) {
  console.error(errors, (await loc('body').innerText()).slice(-380))
  await page.screenshot({ path: 'mac/build/desktop-fail' + (wk ? '-wk' : '') + '.png' })
  throw e
} finally {
  await app.close()
}
