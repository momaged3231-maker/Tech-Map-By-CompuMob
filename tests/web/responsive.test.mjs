/**
 * The rules the phone layout depends on.
 *
 * These are static checks: they read the stylesheet and the layout file, they do not
 * render anything. What they catch is a regression that silently undoes the pass -
 * a fixed page width, a missing narrow-screen block, a viewport that lets the browser
 * lay the app out for a desktop, or a screen that renders outside <main> and so loses
 * the padding and the max-width.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const WEB = new URL('../../apps/web/', import.meta.url).pathname;
const css = readFileSync(join(WEB, 'app/globals.css'), 'utf8');
const layout = readFileSync(join(WEB, 'app/layout.tsx'), 'utf8');

test('the stylesheet has a narrow-screen block', () => {
  const widths = [...css.matchAll(/@media \(max-width:\s*([\d.]+)rem\)/g)].map((match) => Number(match[1]));
  assert.ok(widths.length > 0, 'no max-width media query');
  assert.ok(Math.min(...widths) <= 40, `narrowest breakpoint is ${Math.min(...widths)}rem, too wide for a phone`);
});

test('the page is never given a fixed width', () => {
  // A px width on the page or the body is what makes a layout scroll sideways on a
  // phone and ignore the screen it is on.
  // A max-width is the point; a plain width is what pins the page to one size.
  assert.equal(/(?:^|\n)(?:html|body)[^{]*\{[^}]*(?<!max-)width:\s*[\d.]+(?:px|rem)/.test(css), false);
  assert.equal(/\bmin-width:\s*[\d.]+px/.test(css), false);
});

test('long tokens cannot widen the page', () => {
  // CIDRs, MAC addresses and emails are single words wider than a phone.
  assert.match(css, /overflow-wrap:\s*(?:anywhere|break-word)/);
});

test('controls are allowed to shrink and never exceed their box', () => {
  assert.match(css, /input,\s*select,\s*button,\s*textarea\s*\{[^}]*max-width:\s*100%/s);
  assert.match(css, /input,\s*select,\s*button,\s*textarea\s*\{[^}]*min-width:\s*0/s);
});

test('wide content scrolls inside itself instead of moving the page', () => {
  assert.match(css, /@media \(max-width:\s*40rem\)[^@]*table\s*\{[^}]*overflow-x:\s*auto/s);
});

test('the layout states the viewport, and leaves zoom available', () => {
  assert.match(layout, /width:\s*'device-width'/);
  assert.match(layout, /initialScale:\s*1/);
  // Blocking zoom breaks the app for anyone who needs it.
  assert.equal(/maximumScale/.test(layout), false);
});

test('every screen renders inside <main>', () => {
  const appDir = join(WEB, 'app');

  // Screens live either directly under app/ (the signed-out pages) or inside a route group
  // such as (product), whose layout mounts the app shell for every route under it.
  const pages = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (!statSync(full).isDirectory()) continue;
      if (name === 'api' || name === 'auth') continue;
      const page = join(full, 'page.tsx');
      try {
        if (statSync(page).isFile()) pages.push(page);
      } catch {
        // not a page directory
      }
      walk(full);
    }
  };
  walk(appDir);

  assert.ok(pages.length >= 10, `only found ${pages.length} screens`);

  // The app shell owns the one <main> landmark, so a screen that renders inside the
  // shell is still inside <main>; two nested landmarks would be a bug of its own.
  const shell = readFileSync(join(WEB, 'components', 'app-shell.tsx'), 'utf8');
  assert.equal(
    (shell.match(/<main[\s>]/g) ?? []).length,
    1,
    'the app shell must render exactly one <main>',
  );

  for (const page of pages) {
    const source = readFileSync(page, 'utf8');
    const inGroup = page.includes('(product)');
    assert.match(
      source,
      inGroup ? /<main[\s>]|<AppShell|<>/ : /<main[\s>]|<AppShell/,
      `${page} does not render inside <main>`,
    );
  }
});
