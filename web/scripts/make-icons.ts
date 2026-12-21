/**
 * Renders public/icon.svg to the PNG sizes a web app manifest needs, plus a full-bleed maskable variant.
 *
 *   PW_CHANNEL=chrome npx tsx scripts/make-icons.ts      (omit PW_CHANNEL to use Playwright's own Chromium)
 *
 * The PNGs are committed, so this only needs to run when the icon changes.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const glyph = `
  <path d="M148 372V256H364V176" fill="none" stroke="#ff79cf" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="104" y="344" width="88" height="88" rx="16" fill="#ffffff"/>
  <rect x="320" y="80" width="88" height="88" rx="16" fill="#ffffff"/>`;
// Maskable icons are cropped by the OS to a circle or squircle, so the artwork must sit in the central 80%.
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#0d4a8a"/><g transform="translate(256 256) scale(0.68) translate(-256 -256)">${glyph}</g></svg>`;

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const page = await browser.newPage();

async function render(svg: string, size: number, file: string) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<!doctype html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`);
  writeFileSync(file, await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }));
  console.log(`wrote ${file}`);
}

const any = readFileSync('public/icon.svg', 'utf8');
await render(any, 192, 'public/icon-192.png');
await render(any, 512, 'public/icon-512.png');
await render(maskable, 512, 'public/icon-maskable-512.png');
await browser.close();
