import { chromium } from 'playwright-core'
import { loadEditor } from '../tests/editor.mjs'
const browser = await chromium.launch({
  executablePath: '/usr/bin/chromium',
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'],
})
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.on('console', (m) => console.log(m.type(), m.text().slice(0, 250)))
page.on('pageerror', (e) => console.error(e))
await loadEditor(page)
await page.waitForTimeout(520)
await page.screenshot({ path: 'mac/build/Studio.png' })
await browser.close()
