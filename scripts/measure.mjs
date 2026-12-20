import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import fs from 'node:fs'
const script = await build({
  stdin: {
    contents:
      "import {demo,endOf} from './src/model.ts';import {render} from './src/engine.ts';Object.assign(window,{demo,render,endOf})",
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  format: 'iife',
})
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--no-sandbox'] })
const p = await browser.newPage()
await p.addScriptTag({ content: script.outputFiles[0].text })
const stats = await p.evaluate(async () => {
  const s = demo(),
    levels = []
  for (const t of [...s.tracks, null]) {
    const out = await render(
      t ? { ...s, tracks: [t], master: { ...s.master, vol: 1 } } : s,
      44100,
      0,
      endOf(s),
      0,
    )
    const peaks = []
    for (const channel of [0, 1]) {
      const a = out.getChannelData(channel)
      let peak = 0,
        max = 0
      for (let i = 0; i < a.length; i += 2048) {
        let energy = 0
        for (let j = i; j < i + 2048 && j < a.length; j++) {
          energy += a[j] * a[j]
          max = Math.max(max, Math.abs(a[j]))
        }
        peak = Math.max(peak, Math.sqrt(energy / 2048))
      }
      peaks.push(+peak.toFixed(4))
    }
    levels.push(peaks)
  }
  return levels
})
console.log('46 ms maximum RMS for demo stems and master', stats)
fs.writeFileSync('src/levels.json', JSON.stringify(stats))
await browser.close()
