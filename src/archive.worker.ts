import { unzipSync } from 'fflate'
import { audioExt } from './media.ts'
self.onmessage = (event: MessageEvent<ArrayBuffer>) => {
  try {
    let total = 0
    const data = unzipSync(new Uint8Array(event.data), {
      filter: (f) => {
        if (
          /(^|[\\/])(__MACOSX|\.)/.test(f.name) ||
          (!audioExt.test(f.name) && !/\.(flp|json|bin)$/i.test(f.name))
        )
          return false
        total += f.originalSize
        if (total > 512 * 1024 * 1024)
          throw Error('Expanded archive exceeds 512 MB. Open the project separately and relink media.')
        return true
      },
    })
    self.postMessage({ data }, { transfer: Object.values(data).map((a) => a.buffer as ArrayBuffer) })
  } catch (e) {
    self.postMessage({ error: (e as Error).message || 'Cannot open archive.' })
  }
}
