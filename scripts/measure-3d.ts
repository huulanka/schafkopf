/**
 * Measures what the 3D tavern costs on the real GPU, from outside: the page's WebGL calls are counted and timed by a
 * probe injected before the game loads, so any two builds can be compared without touching their code.
 *
 *   npm run build && npm run measure:3d -- --out after.json
 *   npm run measure:3d -- --dist /path/to/other/dist --out before.json --shots shots/before
 *
 * Options: --dist (default dist), --quality hoch|mittel, --width/--height/--dpr (default 1512×860 at 2),
 * --seed (7), --seconds per phase (6; play takes twice that), --only idle|play, --headless, --shots <dir> for a picture per phase, --out <json>.
 *
 * Two kinds of numbers. The **load** of a phase is what the browser really used: GPU time per second from the macOS
 * driver's per-process counter (1000 ms/s would be the whole GPU) and CPU time of all its processes. The **cost of a
 * frame** is taken in a second, short run that waits for the GPU after every frame (or pass), because timer queries
 * overlap on Apple's tile-based GPUs. Waiting makes the passes a little dearer; compare them with each other.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type CDPSession, type Page } from 'playwright';
import { preview } from 'vite';

const { values: opt } = parseArgs({
  options: {
    dist: { type: 'string', default: 'dist' },
    quality: { type: 'string', default: 'hoch' },
    width: { type: 'string', default: '1512' },
    height: { type: 'string', default: '860' },
    dpr: { type: 'string', default: '2' },
    seed: { type: 'string', default: '7' },
    seconds: { type: 'string', default: '6' },
    port: { type: 'string', default: '4191' },
    out: { type: 'string' },
    shots: { type: 'string' },
    only: { type: 'string' },
    headless: { type: 'boolean', default: false },
  },
});
const SECONDS = Number(opt.seconds);
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Runs in the page before anything else. Everything it needs is inside, because it is sent as source text. */
function probe(): void {
  type Mode = 'free' | 'frame' | 'pass';
  interface Stat {
    frames: number;
    draws: number;
    tris: number;
    shadowFrames: number;
    passes: Record<string, number[]>;
    cpu: number[];
    gaps: number[];
    raf: number;
  }
  const fresh = (): Stat => ({
    frames: 0,
    draws: 0,
    tris: 0,
    shadowFrames: 0,
    passes: {},
    cpu: [],
    gaps: [],
    raf: 0,
  });
  const P = { mode: 'free' as Mode, on: false, scene: fresh(), hand: fresh() };
  Object.assign(window, { __probe: P, __probeReset: () => ((P.scene = fresh()), (P.hand = fresh())) });

  interface Ctx {
    end(): void;
  }
  const contexts: Ctx[] = [];
  const get = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, ...a: unknown[]) => unknown;
  const seen = new WeakSet<object>();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) {
    const gl = get.apply(this, a) as WebGL2RenderingContext | null;
    if (gl && a[0] === 'webgl2' && !seen.has(gl)) {
      seen.add(gl);
      // The page's own check for WebGL makes a context that never draws; it costs nothing here.
      contexts.push(watch(gl, this));
    }
    return gl;
  } as typeof HTMLCanvasElement.prototype.getContext;

  function watch(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement): Ctx {
    const stat = () => (canvas.id === 'handszene' ? P.hand : P.scene);
    let drew = false;
    let last = 0;
    let shadow = false;
    let depthOnly = false;
    let vp = [0, 0];
    let target = 'screen';
    let bound: WebGLFramebuffer | null = null;
    const depthFbo = new WeakMap<object, boolean>();
    /** Start and name of the part being timed, and the time per name of this frame. */
    let open: { t: number; name: string } | null = null;
    let by: Record<string, number> = {};

    // Waiting for the GPU: draw into a texture of our own and read it back.
    const native = {
      bind: gl.bindFramebuffer.bind(gl),
      clear: gl.clear.bind(gl),
    };
    let own: WebGLFramebuffer | null = null;
    const pixel = new Uint8Array(4);
    const sync = () => {
      const draw = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
      const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
      const scissor = gl.isEnabled(gl.SCISSOR_TEST);
      if (!own) {
        const rb = gl.createRenderbuffer();
        const old = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null;
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
        own = gl.createFramebuffer()!;
        native.bind(gl.FRAMEBUFFER, own);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
        gl.bindRenderbuffer(gl.RENDERBUFFER, old);
      }
      native.bind(gl.FRAMEBUFFER, own);
      if (scissor) gl.disable(gl.SCISSOR_TEST);
      native.clear(gl.COLOR_BUFFER_BIT);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (scissor) gl.enable(gl.SCISSOR_TEST);
      native.bind(gl.DRAW_FRAMEBUFFER, draw);
      native.bind(gl.READ_FRAMEBUFFER, read);
    };
    const stop = () => {
      if (!open) return;
      sync();
      by[open.name] = (by[open.name] ?? 0) + performance.now() - open.t;
      open = null;
    };
    const G = gl as unknown as Record<string, (...a: unknown[]) => unknown>;
    const wrap = (name: string, before: (a: unknown[]) => void) => {
      const f = G[name]!.bind(gl);
      G[name] = (...a: unknown[]) => {
        before(a);
        return f(...a);
      };
    };
    const count = (n: number, mode: number, inst = 1) => {
      if (!P.on) return;
      drew = true;
      const s = stat();
      s.draws++;
      if (mode === gl.TRIANGLES) s.tris += (n / 3) * inst;
      if (vp[0] === vp[1] && vp[0]! >= 1024) shadow = true;
      if (!open && P.mode !== 'free')
        open = { t: performance.now(), name: P.mode === 'frame' ? 'frame' : `${target} ${vp[0]}×${vp[1]}` };
    };
    wrap('drawElements', a => count(a[1] as number, a[0] as number));
    wrap('drawArrays', a => count(a[2] as number, a[0] as number));
    wrap('drawElementsInstanced', a => count(a[1] as number, a[0] as number, a[4] as number));
    wrap('drawArraysInstanced', a => count(a[2] as number, a[0] as number, a[3] as number));
    wrap('viewport', a => (vp = [a[2] as number, a[3] as number]));
    wrap('framebufferTexture2D', a => {
      if (bound && a[1] === gl.COLOR_ATTACHMENT0) depthFbo.set(bound, !a[3]);
      else if (bound && !depthFbo.has(bound)) depthFbo.set(bound, true);
    });
    wrap('framebufferRenderbuffer', a => {
      if (bound && a[1] === gl.COLOR_ATTACHMENT0) depthFbo.set(bound, !a[3]);
    });
    wrap('drawBuffers', a => {
      if (bound)
        depthFbo.set(
          bound,
          (a[0] as number[]).every(x => x === gl.NONE),
        );
    });
    wrap('bindFramebuffer', a => {
      if (a[0] === gl.READ_FRAMEBUFFER) return;
      if (P.mode === 'pass' && a[1] !== bound) stop();
      bound = a[1] as WebGLFramebuffer | null;
      depthOnly = !!bound && depthFbo.get(bound) === true;
      target = !bound ? 'screen' : depthOnly ? 'depth' : 'target';
    });

    return {
      end() {
        stop();
        if (drew) {
          const s = stat();
          const now = performance.now();
          s.frames++;
          if (last) s.gaps.push(now - last);
          last = now;
          if (shadow) s.shadowFrames++;
          for (const [k, v] of Object.entries(by)) (s.passes[k] ??= []).push(v);
        }
        by = {};
        drew = shadow = false;
      },
    };
  }

  // One animation frame (or the hidden tab's timer) is one frame of the game.
  const timed =
    (f: (t: number) => void) =>
    (t: number): void => {
      const t0 = performance.now();
      f(t);
      if (P.on) {
        P.scene.raf++;
        P.scene.cpu.push(performance.now() - t0);
      }
      for (const c of contexts) c.end();
    };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = f => raf(timed(f));
}

interface Raw {
  frames: number;
  draws: number;
  tris: number;
  shadowFrames: number;
  passes: Record<string, number[]>;
  cpu: number[];
  gaps: number[];
  raf: number;
}

const quantile = (a: number[], q: number) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};
const r = (x: number, d = 1) => Number(x.toFixed(d));

/** Seconds the page's main thread has worked so far. */
async function taskTime(cdp: CDPSession): Promise<number> {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return metrics.find(m => m.name === 'TaskDuration')?.value ?? 0;
}

/** GPU milliseconds and CPU seconds that the browser with this root process has used so far. */
function used(root: number): { gpu: number; cpu: number } {
  const ps = execFileSync('ps', ['-Ao', 'pid=,ppid=,time='], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map(l => l.trim().split(/\s+/));
  const mine = new Set([root]);
  for (let n = 0; n !== mine.size;) {
    n = mine.size;
    for (const [pid, ppid] of ps) if (mine.has(Number(ppid))) mine.add(Number(pid));
  }
  let cpu = 0;
  for (const [pid, , time] of ps)
    if (mine.has(Number(pid))) cpu += time!.split(':').reduce((a, x) => a * 60 + Number(x), 0);
  let gpu = 0;
  if (process.platform === 'darwin') {
    const io = execFileSync('ioreg', ['-c', 'AGXDeviceUserClient', '-r', '-l', '-w0'], {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
    });
    // One block per client of the GPU driver, with the process and the time it has used.
    for (const block of io.split('+-o AGXDeviceUserClient')) {
      const pid = /"IOUserClientCreator" = "pid (\d+)/.exec(block)?.[1];
      if (!pid || !mine.has(Number(pid))) continue;
      for (const m of block.matchAll(/"accumulatedGPUTime"=(\d+)/g)) gpu += Number(m[1]) / 1e6;
    }
  }
  return { gpu, cpu };
}

async function phase(page: Page, cdp: CDPSession, root: number, name: string, seconds = SECONDS) {
  const start = (mode: string) =>
    page.evaluate(m => {
      const w = window as unknown as { __probe: { mode: string; on: boolean }; __probeReset(): void };
      w.__probe.mode = m;
      w.__probeReset();
      w.__probe.on = true;
    }, mode);
  const stop = () =>
    page.evaluate(() => {
      const p = (window as unknown as { __probe: { on: boolean; mode: string; scene: unknown; hand: unknown } })
        .__probe;
      p.on = false;
      p.mode = 'free';
      const c = document.querySelector<HTMLCanvasElement>('#szene')!;
      return { scene: p.scene, hand: p.hand, px: `${c.width}×${c.height}` };
    }) as Promise<{ scene: Raw; hand: Raw; px: string }>;

  const u0 = used(root);
  const m0 = await taskTime(cdp);
  const t0 = performance.now();
  await start('free');
  await wait(seconds * 1000);
  const { scene, hand, px } = await stop();
  const sec = (performance.now() - t0) / 1000;
  const m1 = await taskTime(cdp);
  const u1 = used(root);
  const out = {
    canvas: px,
    fps: r(scene.frames / sec),
    'GPU ms/s': r((u1.gpu - u0.gpu) / sec, 0),
    'CPU %': r(((u1.cpu - u0.cpu) / sec) * 100, 0),
    'main thread %': r(((m1 - m0) / sec) * 100, 0),
    'draws/frame': r(scene.frames ? scene.draws / scene.frames : 0, 0),
    'k tris/frame': r(scene.frames ? scene.tris / scene.frames / 1000 : 0, 0),
    'shadow redraws/s': r(scene.shadowFrames / sec),
    'slowest 1% gap ms': r(quantile(scene.gaps, 0.99), 0),
    'hand fps': r(hand.frames / sec),
  };
  let frame = 0;
  let passes: Record<string, number> = {};
  if (scene.frames) {
    await start('frame');
    await wait(2500);
    frame = r(quantile((await stop()).scene.passes.frame ?? [], 0.5), 2);
    await start('pass');
    await wait(2500);
    const split = (await stop()).scene;
    passes = Object.fromEntries(
      Object.entries(split.passes)
        .map(([k, v]) => [k, r((quantile(v, 0.5) * v.length) / Math.max(1, split.frames), 2)] as const)
        .sort((x, y) => y[1] - x[1]),
    );
  }
  console.log(`\n${name}: ${frame} ms per frame when waiting for the GPU`);
  console.table([out]);
  console.log('  ms per pass:', passes);
  return { name, ...out, 'ms/frame': frame, passes };
}

async function main(): Promise<void> {
  const server = await preview({
    build: { outDir: resolve(opt.dist) },
    preview: { port: Number(opt.port), strictPort: true },
    logLevel: 'silent',
  });
  const launched = await chromium.launchServer({
    headless: opt.headless,
    ...(opt.headless ? { channel: 'chromium' } : {}),
    args: ['--use-angle=metal', '--ignore-gpu-blocklist'],
  });
  const root = launched.process().pid!;
  const browser = await chromium.connect(launched.wsEndpoint());
  const results: unknown[] = [];
  try {
    const open = async (query: string) => {
      const ctx = await browser.newContext({
        viewport: { width: Number(opt.width), height: Number(opt.height) },
        deviceScaleFactor: Number(opt.dpr),
      });
      await ctx.addInitScript(`globalThis.__name = f => f; (${probe.toString()})();`);
      const page = await ctx.newPage();
      page.on('pageerror', e => console.error('page error:', e.message));
      await page.goto(`http://localhost:${opt.port}/?ansicht=3d&qualitaet=${opt.quality}&seed=${opt.seed}${query}`);
      await page.waitForFunction(() => document.body.classList.contains('d3'), null, { timeout: 240_000 });
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Performance.enable');
      await wait(4000);
      return { ctx, page, cdp };
    };
    const shot = async (page: Page, name: string) => {
      if (!opt.shots) return;
      mkdirSync(opt.shots, { recursive: true });
      await page.screenshot({ path: join(opt.shots, `${name}.png`) });
    };

    // Idle: the cards are dealt and the table waits for the player's decision.
    let info: unknown = null;
    if (opt.only !== 'play') {
      const a = await open('');
      if (await a.page.locator('#dlg.an').count()) await a.page.keyboard.press('Escape');
      await wait(3000);
      info = await a.page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2')!;
        const e = gl.getExtension('WEBGL_debug_renderer_info')!;
        return {
          gpu: gl.getParameter(e.UNMASKED_RENDERER_WEBGL) as string,
          canvas: [...document.querySelectorAll<HTMLCanvasElement>('#szene, #handszene')].map(c => [
            c.id,
            c.width,
            c.height,
          ]),
        };
      });
      console.log(info);
      await shot(a.page, 'idle');
      results.push(await phase(a.page, a.cdp, root, 'idle'));

      // Hidden: another tab is in front.
      const other = await a.ctx.newPage();
      await other.bringToFront();
      await a.page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { get: () => true, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await wait(500);
      results.push(await phase(a.page, a.cdp, root, 'hidden', 3));
      await a.ctx.close();
    }

    // Play: four Originale play by themselves.
    if (opt.only !== 'idle') {
      const b = await open('&autoplay=1');
      await shot(b.page, 'play');
      results.push(await phase(b.page, b.cdp, root, 'play', SECONDS * 2));
      await b.ctx.close();
    }
    if (opt.out)
      writeFileSync(opt.out, JSON.stringify({ at: new Date().toISOString(), opt, info, results }, null, 2) + '\n');
  } finally {
    await browser.close();
    await launched.close();
    server.httpServer.close();
  }
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
