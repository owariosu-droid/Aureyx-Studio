import { webkit, chromium } from 'playwright-core'
import { loadEditor, readSave } from './editor.mjs'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'
const wk = process.env.WEBKIT
const browser = await (wk ? webkit : chromium).launch({
  executablePath: wk || process.env.CHROME || '/usr/bin/chromium',
  args: wk ? [] : ['--no-sandbox'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1160, height: 804 } })
  p.on('pageerror', console.error)
  await loadEditor(p, !!wk, true)
  const open = async (n) => p.evaluate((n) => window.macAction(n), n)
  const output = async () => (await readSave(p)).buffer
  await p.keyboard.press('5')
  const gain = p.locator('.gain-lane').first()
  await gain.click({ position: { x: 128, y: 20 } })
  await gain.click({ position: { x: 230, y: 35 } })
  assert.equal(await gain.locator('button').count(), 2)
  await open(4)
  const project = await output()
  const { song } = JSON.parse(new TextDecoder().decode(unzipSync(project)['project.json']))
  assert.equal(song.tracks[0].envelope.length, 2)
  await open(5)
  await p.getByRole('button', { name: 'Export WAV', exact: true }).click()
  const wav = await output()
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.length, (30 + 2) * 44100 * 2 * 3 + 44)
  console.log('Native bridge simulation from editor passed', wav.length, 'bytes')
} finally {
  await browser.close()
}
