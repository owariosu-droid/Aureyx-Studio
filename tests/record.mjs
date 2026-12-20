import { loadEditor } from './editor.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})
try {
  const p = await b.newPage({ viewport: { width: 1100, height: 730 } })
  p.on('pageerror', console.error)
  await loadEditor(p)
  await p.locator('.record').click()
  await p.getByText('Record microphone').click()
  await p.getByText('Stop and add take').waitFor()
  await p.waitForTimeout(1300)
  await p.getByText('Stop and add take').click()
  await p.locator('.clip-name').filter({ hasText: 'Take' }).waitFor({ timeout: 5000 })
  await p.getByRole('button', { name: 'Mixer', exact: true }).click()
  assert.equal(await p.locator('.strip').count(), 10)
  await p.keyboard.press('r')
  await p.keyboard.press('a')
  await p.waitForTimeout(260)
  await p.keyboard.press('s')
  await p.keyboard.press('r')
  assert.ok((await p.locator('.note').count()) >= 2)
  console.log('Mock audio take and keyboard recording passed')
} finally {
  await b.close()
}
