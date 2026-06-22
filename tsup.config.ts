import { defineConfig } from 'tsup'

export default defineConfig({
  entry: { cli: 'src/cli.tsx' },
  format: ['esm'],
  target: 'node18',
  platform: 'node',
  clean: true,
  // Bundle our own src; keep node_modules external (resolved at runtime).
  bundle: true,
  splitting: false,
  sourcemap: true,
  dts: false,
  // Shebang so the built file is directly executable as the `ccui` bin.
  banner: { js: '#!/usr/bin/env node' },
})
