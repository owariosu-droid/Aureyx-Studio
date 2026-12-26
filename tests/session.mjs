import { chromium, webkit } from 'playwright-core'
import { zipSync, strToU8 } from 'fflate'
import assert from 'node:assert/strict'
import { empty, track, pattern, clip, note } from '../src/model.ts'
import { loadEditor } from './editor.mjs'
const wk = process.env.WEBKIT
const app = await (wk ? webkit : chromium).launch({
  executablePath: wk || process.env.CHROME || '/usr/bin/chromium',
  args: wk
    ? []
    : ['--no-sandbox', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required'],
})
try {
  const song = empty(),
    p = pattern('Load check', 4)
  song.patterns = [p]
  song.loop = [0, 128]
  for (let i = 0; i < 128; i++) {
    const t = track(i, 'Channel ' + (i + 1), 'Crypt Kick')
    song.tracks.push(t)
    p.parts[t.id] = [note(0, 60, 0.25)]
    for (let j = 0; j < 32; j++) song.clips.push(clip(t.id, j * 4, 4, p.id))
  }
  const data = zipSync({ 'project.json': strToU8(JSON.stringify({ song, assets: {} })) })
  const page = await app.newPage({ viewport: { width: 1280, height: 800 } })
  page.setDefaultTimeout(15000)
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  await loadEditor(page, !!wk)
  const snapshot = () =>
    page.evaluate(() => ({
      elements: document.getElementsByTagName('*').length,
      strips: document.querySelectorAll('.strip').length,
      meters: document.querySelectorAll('[data-bus]').length,
      heapMB: Math.round(performance.memory?.usedJSHeapSize / 1048576) || null,
    }))
  const start = await snapshot()
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles({ name: '128.aureyx', mimeType: 'application/octet-stream', buffer: Buffer.from(data) })
  await page.locator('.track-label').getByText('Channel 1', { exact: true }).waitFor()
  await page.waitForTimeout(400)
  const loaded = await snapshot()
  console.log(JSON.stringify({ start, loaded }))
  await page.locator('.channels').evaluate((x) => {
    x.scrollLeft = x.scrollWidth
  })
  await page
    .locator('.channels .strip')
    .getByText('Channel 128', { exact: true })
    .waitFor({ state: 'visible' })
  await page.locator('#sequence').evaluate((x) => {
    x.scrollTop = x.scrollHeight
    x.scrollLeft = x.scrollWidth
  })
  await page.locator('.track-label').getByText('Channel 128', { exact: true }).waitFor()
  await page.setViewportSize({ width: 880, height: 580 })
  await page.waitForTimeout(200)
  await page.locator('.track-label').getByText('Channel 128', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  if (!process.env.BASELINE) {
    assert(loaded.strips <= 24)
    assert(loaded.elements < 3800)
  }
} finally {
  await app.close()
}
