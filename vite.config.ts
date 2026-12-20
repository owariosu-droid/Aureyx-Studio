import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({
  root: 'mac/editor',
  plugins: [viteSingleFile()],
  esbuild: { jsx: 'automatic' },
  build: {
    outDir: '../build/editor',
    emptyOutDir: true,
    target: 'safari15',
    cssTarget: 'safari15',
    modulePreload: false,
  },
})
