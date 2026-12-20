import { openFLP } from './flp'
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ song: openFLP(data.buffer, data.name) })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
