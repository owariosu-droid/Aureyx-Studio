import { sampleData } from '../src/voices.ts'
import { soundGroups } from '../src/model.ts'
import fs from 'node:fs'
const bank = {}
for (const k of [
  'choir',
  'kick',
  'kickfill',
  'tail',
  'wind',
  'snare',
  ...soundGroups.Drums,
  ...soundGroups.Effects,
]) {
  const data = sampleData(k),
    n = k === 'choir' ? 1024 : 512
  const peaks = Array.from({ length: n }, (_, i) => {
    let x = 0
    for (let j = Math.floor((i * data.length) / n); j < ((i + 1) * data.length) / n; j++)
      x = Math.max(x, Math.abs(data[j]))
    return x
  })
  const max = Math.max(...peaks)
  bank[k] = Buffer.from(peaks.map((p) => Math.round((p / max) * 255))).toString('base64')
}
fs.writeFileSync('src/peaks.json', JSON.stringify(bank))
