/**
 * End-to-end checks of the built game in a real browser: a whole deal at the classic table, the 3D tavern,
 * and an online table between two tabs. Run with `npm run build && npm run e2e`.
 */
import { existsSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { preview, type PreviewServer } from 'vite';

const PORT = Number(process.env.E2E_PORT ?? 4181);
const BASE = `http://localhost:${PORT}`;

let server: PreviewServer;
let browser: Browser;

beforeAll(async () => {
  if (!existsSync('dist/index.html')) throw new Error('Run `npm run build` first.');
  server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
  // SwiftShader gives WebGL on machines without a GPU (CI).
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
});

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

/** A fresh page that records every console error and uncaught exception. */
async function page(ctx: BrowserContext, errors: string[]): Promise<Page> {
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(String(e)));
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return p;
}

describe('classic table', () => {
  it('plays a whole deal to the settlement', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    const p = await page(ctx, errors);
    await p.goto(`${BASE}/?ansicht=klassisch&seed=11&autoplay=1&tempo=schnell`);
    // The Kreidetafel counts the deal once it is settled.
    await p.waitForFunction(() => /Runde [1-9]/.test(document.body.innerText), null, { timeout: 90_000 });
    expect(errors).toEqual([]);
    await ctx.close();
  });

  it('replays the finished deal up to the last trick', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    const p = await page(ctx, errors);
    await p.goto(`${BASE}/?ansicht=klassisch&seed=11&autoplay=1&tempo=schnell`);
    await p.click('#dlg.an [data-v="replay"]', { timeout: 90_000 });
    // All hands are open at the start, and every one of the player's decisions gets a verdict.
    expect(await p.locator('.rp-hand .card').count()).toBe(32);
    await p.waitForFunction(() => {
      const own = [...document.querySelectorAll('#rp-liste .rp-zug')];
      return own.length > 0 && own.every(b => b.matches('.gut, .ok, .fehler'));
    });
    await p.keyboard.press('ArrowRight');
    expect(await p.inputValue('#rp-pos')).toBe('1');
    await p.keyboard.press('End');
    expect(await p.locator('.rp-hand .card').count()).toBe(0);
    expect(await p.locator('.rp-stich .card').count()).toBe(4);
    expect(await p.textContent('#rp-text')).toMatch(/^Stich 8: .*Da Stich ghert/);
    // Closing it leads back to the settlement, from where the evening goes on.
    await p.click('#dlg [data-v="ok"]');
    await p.waitForSelector('#dlg.an [data-v="weiter"]');
    expect(errors).toEqual([]);
    await ctx.close();
  });

  it('shows the welcome menu and the school', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors: string[] = [];
    const p = await page(ctx, errors);
    await p.goto(`${BASE}/`);
    // The very first start asks whether the player knows the game; after that the menu comes at once.
    await p.click('#dlg.an [data-v="kann"]');
    await p.waitForSelector('#dlg.an [data-v="spielen"]');
    await p.reload();
    await p.click('#dlg.an [data-v="schule"]');
    await p.waitForFunction(() => /Einstieg 1/.test(document.body.innerText));
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

describe('guided first game', () => {
  const start = async (viewport: { width: number; height: number }, errors: string[]) => {
    const ctx = await browser.newContext({ viewport });
    const p = await page(ctx, errors);
    await p.goto(`${BASE}/?ansicht=klassisch&tempo=schnell`);
    await p.click('#dlg.an [data-v="neu"]');
    return { ctx, p };
  };

  it.each([
    ['a desktop', { width: 1280, height: 800 }],
    ['a phone', { width: 390, height: 844 }],
  ])('leads from the first start to the end of the game on %s', async (_name, viewport) => {
    const errors: string[] = [];
    const { ctx, p } = await start(viewport, errors);
    for (let i = 0; i < 4; i++) await p.click('#wirt [data-w="next"]');
    // A wrong ace is explained, the right one is called.
    await p.click('#wirt [data-w="S"]');
    await p.waitForFunction(() => /hast du selbst/.test(document.getElementById('wirt')!.innerText));
    await p.click('#wirt [data-w="G"]');
    await p.click('#wirt [data-w="next"]');
    await p.click('#wirt [data-w="next"]:text("Los geht")');
    for (let n = 1; n <= 8; n++) {
      await p.waitForFunction(k => document.getElementById('wirt')!.innerText.includes(`Stich ${k} von 8`), n);
      expect(await p.locator('#offen .card').count()).toBeGreaterThanOrEqual(3 * (8 - n));
      // Nothing may cover the cards the player has to click.
      await p.locator('#hand .card.ok').first().click();
      // The Wirt may ask whether that was meant.
      const sure = p.locator('#wirt [data-w="y"]');
      const done = p.waitForFunction(k => document.querySelectorAll('#hand .card').length === 8 - k, n);
      await Promise.race([done, sure.click().then(() => done)]);
      if (n < 8) await p.click('#wirt [data-w="next"]');
    }
    await p.waitForFunction(() => /120|Augen, die Gegner/.test(document.getElementById('dlg-box')!.innerText));
    await p.click('#dlg.an [data-v="schule"]');
    await p.waitForSelector('#schule.an');
    // The balance is untouched, and the question does not come again.
    expect(await p.evaluate(() => localStorage.getItem('schafkopf.konto.v2'))).toBeNull();
    await p.reload();
    await p.waitForSelector('#dlg.an [data-v="spielen"]');
    expect(errors).toEqual([]);
    await ctx.close();
  });

  it('can be left at any time', async () => {
    const errors: string[] = [];
    const { ctx, p } = await start({ width: 1280, height: 800 }, errors);
    await p.click('#wirt [data-w="quit"]');
    // The normal game follows, with hidden cards.
    await p.waitForFunction(() => !document.body.classList.contains('gefuehrt'));
    await p.waitForFunction(() => /Runde/.test(document.getElementById('tafel')!.innerText));
    expect(await p.locator('#offen .card').count()).toBe(0);
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

describe('3D tavern', () => {
  it('builds the room and seats the Originale without errors', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    const p = await page(ctx, errors);
    await p.goto(`${BASE}/?ansicht=3d&qualitaet=mittel&seed=7`);
    // The figures are meshed in workers, so even a software renderer gets them seated.
    await p.waitForFunction(() => document.body.classList.contains('d3'), null, { timeout: 110_000 });
    await p.waitForTimeout(3000);
    expect(await p.locator('canvas#szene').count()).toBe(1);
    // The own hand is drawn in 3D, while its DOM cards stay there for clicks, keys and screen readers.
    await p.click('[data-v="kann"]');
    await p.click('[data-v="spielen"]');
    await p.waitForFunction(() => document.querySelectorAll('#hand .card').length >= 4, null, { timeout: 60_000 });
    await p.waitForFunction(() => document.body.classList.contains('hand3d'));
    expect(await p.locator('canvas#handszene').count()).toBe(1);
    expect(await p.locator('#hand .card').first().getAttribute('aria-label')).toBeTruthy();
    // WebGL warnings from the software renderer are fine; real errors are not.
    expect(errors.filter(e => !/GPU stall|WebGL|swiftshader/i.test(e))).toEqual([]);
    await ctx.close();
  }, 150_000);
});

describe('online table', () => {
  it('seats a friend from the link and deals to both', async () => {
    // One browser context: the two tabs talk over a BroadcastChannel (`?netz=lokal`).
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    const host = await page(ctx, errors);
    await host.goto(`${BASE}/?ansicht=klassisch&netz=lokal&tempo=schnell`);
    await host.click('#dlg.an [data-v="kann"]');
    await host.click('[data-v="online"]');
    await host.fill('#online-name', 'Wirtin');
    await host.click('[data-v="los"]');
    const link = await host.inputValue('#online-link');
    expect(link).toMatch(/#tisch=[a-z0-9]+/);

    const guest = await page(ctx, errors);
    // The link does not carry the view; the default would build the 3D tavern in software here.
    await guest.goto(link.replace('?', '?ansicht=klassisch&'));
    await guest.fill('#online-name', 'Gast');
    await guest.click('[data-v="los"]');
    await host.waitForFunction(() => document.getElementById('online-sitze')?.textContent?.includes('Gast'));

    await host.click('[data-v="los"]');
    const dealt = (p: Page) =>
      p.waitForFunction(() => document.querySelectorAll('#hand .card').length >= 4, null, { timeout: 30_000 });
    await Promise.all([dealt(host), dealt(guest)]);
    expect(errors).toEqual([]);
    await ctx.close();
  });
});
