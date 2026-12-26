import fs from 'node:fs/promises'
import sharp from 'sharp'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
const root = 'mac/build/Aureyx Studio.app'
const dest = join(root, 'Contents'),
  res = join(dest, 'Resources')
await fs.mkdir(join(dest, 'MacOS'), { recursive: true })
await fs.mkdir(res, { recursive: true })
await fs.copyFile('mac/build/Aureyx', join(dest, 'MacOS', 'Aureyx'))
await fs.chmod(join(dest, 'MacOS', 'Aureyx'), 0o755)
await fs.copyFile('mac/Info.plist', join(dest, 'Info.plist'))
await fs.copyFile('mac/build/editor/index.html', join(res, 'index.html'))
const icon = []
const length = (n) => {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
for (const [type, n] of Object.entries({
  icp4: 16,
  icp5: 32,
  icp6: 64,
  ic07: 128,
  ic08: 256,
  ic09: 512,
  ic10: 1024,
  ic11: 32,
  ic12: 64,
  ic13: 256,
  ic14: 512,
})) {
  const png = await sharp('mac/icon.svg').resize(n, n).png({ compressionLevel: 9 }).toBuffer()
  icon.push(Buffer.concat([Buffer.from(type), length(png.length + 8), png]))
}
const bytes = Buffer.concat(icon)
await fs.writeFile(
  join(res, 'Aureyx.icns'),
  Buffer.concat([Buffer.from('icns'), length(bytes.length + 8), bytes]),
)
let licenses = 'Aureyx Studio 0.2.0 · Noncommercial preview\n\nThird-party notices\n'
for (const dep of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'midi-file',
  'fflate',
  'flpdiff',
  'typed-binary',
  'cborg',
  'fzstd',
  'immer',
  '@fontsource-variable/inter',
  '@fontsource/pirata-one',
  '@fontsource/ibm-plex-mono',
]) {
  const path = 'node_modules/' + dep
  const license = (await fs.readdir(path)).find((f) => /^LICENSE/i.test(f))
  if (!license) throw Error(dep)
  licenses += '\n\n' + dep + '\n\n' + (await fs.readFile(path + '/' + license, 'utf8'))
}
await fs.writeFile('NOTICES.txt', licenses)
await fs.writeFile(join(res, 'NOTICES.txt'), licenses)
console.log('Built ' + root)
