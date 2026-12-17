/**
 * End-to-end checks of the built game in a real browser: a whole deal at the classic table, the 3D tavern,
 * and an online table between two tabs. Run with `npm run build && npm run e2e`.
 */
import { existsSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { preview, type PreviewServer } from 'vite';

const PORT = 4181;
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
    await p.goto(`${BASE}/?seed=11&autoplay=1&tempo=schnell`);
    // The Kreidetafel counts the deal once it is settled.
    await p.waitForFunction(() => /Runde [1-9]/.test(document.body.innerText), null, { timeout: 90_000 });
    expect(errors).toEqual([]);
    await ctx.close();
  });

  it('shows the welcome menu and the school', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors: string[] = [];
    const p = await page(ctx, errors);
    await p.goto(`${BASE}/`);
    await p.waitForSelector('#dlg.an');
    await p.click('[data-v="schule"]');
    await p.waitForFunction(() => /Lektion|Übung/.test(document.body.innerText));
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

describe('3D tavern', () => {
  it('builds the room without errors', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const errors: string[] = [];
    const p = await page(ctx, errors);
    await p.goto(`${BASE}/?ansicht=3d&qualitaet=mittel&seed=7&autoplay=1&tempo=schnell`);
    // The room is ready when the loading bar is full. Seating the Originale is not awaited here: on a machine
    // without a GPU the sculpting barely gets time between the slow software-rendered frames.
    await p.waitForFunction(() => document.querySelector<HTMLElement>('#laden3d s')?.style.width === '100%', null, {
      timeout: 100_000,
    });
    await p.waitForTimeout(3000);
    expect(await p.locator('canvas#szene').count()).toBe(1);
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
    await host.goto(`${BASE}/?netz=lokal&tempo=schnell`);
    await host.waitForSelector('#dlg.an');
    await host.click('[data-v="online"]');
    await host.fill('#online-name', 'Wirtin');
    await host.click('[data-v="los"]');
    const link = await host.inputValue('#online-link');
    expect(link).toMatch(/#tisch=[a-z0-9]+/);

    const guest = await page(ctx, errors);
    await guest.goto(link);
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
