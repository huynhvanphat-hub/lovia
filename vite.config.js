import { defineConfig } from 'vite'
import path from 'node:path'

export default defineConfig({
  root: 'web',
  publicDir: '../public',
  server: { fs: { allow: ['web', 'shared', 'public', 'node_modules'].map((dir) => path.resolve(dir)) } },
  build: { outDir: '../dist', emptyOutDir: true },
})
