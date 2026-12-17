import { defineConfig } from 'vite';

// The 3D tavern is built as its own ES module (dist/3d/tavern.js, three.js included) and loaded on demand,
// so the main game stays a single small HTML file. There are no asset files: everything is built in code.
export default defineConfig({
  base: './',
  publicDir: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'es2022',
    outDir: 'dist/3d',
    emptyOutDir: false,
    lib: { entry: 'src/three/tavern.ts', formats: ['es'], fileName: () => 'tavern.js' },
  },
});
