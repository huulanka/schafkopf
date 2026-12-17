import { defineConfig } from 'vite';

// WebRTC (Trystero) and the QR code are built as their own ES module (dist/net/online.js) and loaded only
// when a table is opened or joined, so the main game stays a single small HTML file.
export default defineConfig({
  base: './',
  publicDir: false,
  build: {
    target: 'es2022',
    outDir: 'dist/net',
    emptyOutDir: false,
    lib: { entry: 'src/net/online.ts', formats: ['es'], fileName: () => 'online.js' },
  },
});
