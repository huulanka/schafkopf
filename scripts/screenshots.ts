/**
 * Takes the README screenshots and the gameplay GIF from the production build.
 *
 *   npm run build && npm run screenshots
 *
 * Writes docs/images/*.png (`-- tavern` for the 3D shot alone), docs/images/gameplay.gif (needs ffmpeg on PATH)
 * and the PWA icons public/icon-192.png and public/icon-512.png.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { preview } from 'vite';

const OUT = 'docs/images';
const VIDEO = 'test-results/video';
const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 390, height: 844 };

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

async function open(browser: Browser, base: string, query: string, viewport = DESKTOP, mobile = false): Promise<Page> {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: mobile ? 2 : 1.25,
    isMobile: mobile,
    hasTouch: mobile,
  });
  // A fresh table: no stored settings, and the welcome dialog stays closed for game shots.
  const page = await ctx.newPage();
  await page.goto(`${base}/${query}`);
  await page.waitForLoadState('networkidle');
  return page;
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`  ✓ ${name}.png`);
  await page.context().close();
}

/** Wait until the game shows a trick with at least `n` cards on the table. */
async function untilTrick(page: Page, n: number): Promise<void> {
  // Exactly n cards and none in flight, so the shot never catches a trick being collected.
  await page.waitForFunction(
    k => document.querySelectorAll('#stich .card').length === k && !document.querySelector('.card.fly'),
    n,
    { timeout: 60_000, polling: 50 },
  );
}

async function icons(browser: Browser): Promise<void> {
  const page = await browser.newPage();
  for (const size of [192, 512]) {
    await page.setViewportSize({ width: size, height: size });
    await page.goto(`file://${process.cwd()}/public/icon.svg`);
    await page.screenshot({ path: `public/icon-${size}.png`, omitBackground: true });
    console.log(`  ✓ public/icon-${size}.png`);
  }
  await page.close();
}

async function gif(browser: Browser, base: string): Promise<void> {
  rmSync(VIDEO, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport: DESKTOP, recordVideo: { dir: VIDEO, size: DESKTOP } });
  const page = await ctx.newPage();
  const start = Date.now();
  await page.goto(`${base}/?ansicht=3d&qualitaet=mittel&seed=11&autoplay=1`);
  await page.waitForFunction(() => document.body.classList.contains('d3'), null, { timeout: 60_000 });
  // Skip loading and the camera's opening move.
  const from = (Date.now() - start) / 1000 + 5;
  await wait(20_000);
  await ctx.close();
  const file = readdirSync(VIDEO).find(f => f.endsWith('.webm'));
  if (!file) throw new Error('no video recorded');
  renameSync(join(VIDEO, file), join(VIDEO, 'game.webm'));
  const filter =
    'fps=8,scale=600:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none:diff_mode=rectangle';
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-ss',
    String(from),
    '-t',
    '11',
    '-i',
    join(VIDEO, 'game.webm'),
    '-vf',
    filter,
    join(OUT, 'gameplay.gif'),
  ]);
  console.log('  ✓ gameplay.gif');
}

/** The 3D tavern from the player's seat, once the Originale sit at the table and a trick is under way. */
async function tavern(browser: Browser, base: string): Promise<void> {
  const p = await open(browser, base, '?ansicht=3d&seed=7&autoplay=1');
  await p.waitForFunction(() => document.body.classList.contains('d3'), null, { timeout: 240_000 });
  // The camera's opening move, then a few cards on the table.
  await wait(14_000);
  await shot(p, 'tavern');
}

async function main(): Promise<void> {
  if (!existsSync('dist/index.html')) throw new Error('Run `npm run build` first.');
  mkdirSync(OUT, { recursive: true });
  const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'silent' });
  const base = 'http://localhost:4179';
  // WebGL for the 3D shot: the GPU through ANGLE, with SwiftShader as the fallback.
  const browser = await chromium.launch({
    channel: 'chromium',
    args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  try {
    console.log('Screenshots:');
    // `npm run screenshots -- tavern` takes only the 3D shot, `-- gif` only the GIF.
    if (process.argv.includes('gif')) return await gif(browser, base);
    await tavern(browser, base);
    if (process.argv.includes('tavern')) return;
    await icons(browser);

    let p = await open(browser, base, '');
    await p.click('#dlg.an [data-v="kann"]');
    await wait(600);
    await shot(p, 'menu');

    p = await open(browser, base, '?ansicht=klassisch&seed=7&autoplay=1&tempo=schnell');
    await p.waitForFunction(() => document.querySelectorAll('#hand .card').length <= 6, null, { timeout: 60_000 });
    await untilTrick(p, 3);
    await shot(p, 'table');

    p = await open(browser, base, '?ansicht=klassisch&seed=4&autoplay=1&tempo=schnell');
    await p.waitForFunction(() => document.querySelectorAll('#protokoll-liste li').length >= 10, null, {
      timeout: 60_000,
    });
    await untilTrick(p, 3);
    await shot(p, 'explain');

    p = await open(browser, base, '?open=stammtisch');
    await p.waitForSelector('#dlg.an');
    await wait(500);
    await shot(p, 'stammtisch');

    p = await open(browser, base, '?open=schule');
    await wait(500);
    await shot(p, 'school');

    p = await open(browser, base, '?open=lektion:trumpf');
    await wait(400);
    await p.click('[data-s^="quiz:"]');
    await wait(300);
    await p.locator('#schule [data-q]').first().click();
    await wait(400);
    await shot(p, 'quiz');

    p = await open(browser, base, '?ansicht=klassisch&seed=5&autoplay=1&tempo=schnell', MOBILE, true);
    await untilTrick(p, 2);
    await shot(p, 'mobile');

    console.log('GIF:');
    await gif(browser, base);
  } finally {
    await browser.close();
    server.httpServer.close();
  }
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
