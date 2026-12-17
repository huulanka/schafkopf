import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vite';

/** A hash of the code that sculpts the figures: cached figure meshes stay valid while it is unchanged. */
function sculptHash(): string {
  const h = createHash('sha256');
  for (const dir of ['src/three/figure', 'src/three/gen'])
    for (const f of readdirSync(dir).sort()) h.update(f).update(readFileSync(join(dir, f)));
  return h.digest('hex').slice(0, 12);
}

// The 3D tavern is built as its own ES module (dist/3d/tavern.js, three.js included) and loaded on demand,
// so the main game stays a single small HTML file. There are no asset files: everything is built in code.
export default defineConfig({
  base: './',
  publicDir: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production'), __TAVERN_BUILD__: JSON.stringify(sculptHash()) },
  build: {
    target: 'es2022',
    outDir: 'dist/3d',
    emptyOutDir: false,
    lib: { entry: 'src/three/tavern.ts', formats: ['es'], fileName: () => 'tavern.js' },
  },
});
