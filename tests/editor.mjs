import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

// Simulate the WKScriptMessageHandlerWithReply contract in a test process.
// The only document comes from the local build. No listening server is needed.
export async function loadEditor(page, useWebKit = false, bundled = false) {
  const path = resolve(
    bundled ? 'mac/build/Aureyx Studio.app/Contents/Resources/index.html' : 'mac/build/editor/index.html',
  )
  await page.addInitScript(() => {
    const calls = (window.calls = [])
    window.webkit = {
      messageHandlers: {
        aureyx: {
          postMessage: async (message) => {
            calls.push(message)
            return 'ok'
          },
        },
      },
    }
  })
  if (useWebKit) await page.goto(pathToFileURL(path).href)
  else {
    // Chromium requires a secure origin for the simulated microphone.
    await page.route('**/*', (route) =>
      route.request().url() === 'https://aureyx.test/'
        ? route.fulfill({ path, contentType: 'text/html' })
        : route.abort(),
    )
    await page.goto('https://aureyx.test/')
  }
  await page.waitForFunction(() => !!window.macAction)
}

export async function readSave(page) {
  await page.waitForFunction(() => window.calls.includes('finish'), null, { timeout: 80000 })
  const calls = await page.evaluate(() => window.calls.splice(0))
  const chunks = calls.filter((m) => m.startsWith('data:')).map((m) => Buffer.from(m.slice(5), 'base64'))
  assert(chunks.length && chunks.every((b) => b.length <= 384 * 1024))
  assert(!calls.includes('abort'))
  return {
    name: calls.find((m) => /^(save|quick):/.test(m)).replace(/^[^:]+:/, ''),
    mimeType: 'application/octet-stream',
    buffer: Buffer.concat(chunks),
  }
}
