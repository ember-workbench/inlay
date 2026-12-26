import { defineConfig } from 'tsup'

// JS only: `tsc --build` writes the declarations next to it.
export default defineConfig({
  // The worklet is a file of its own: the browser loads it on the audio thread, from its URL.
  entry: ['src/index.ts', 'src/keyboard-worklet.ts'],
  splitting: false,
  // ESM only: every target loads it, Node 22 included (`require(esm)`).
  format: ['esm'],
  target: 'es2022',
  dts: false,
  sourcemap: true,
  clean: false,
  treeshake: true,
})
