import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { invariant, pick, viewFor, views } from './story.mjs';

export async function launch() {
  const options = { headless: true };
  if (process.env.FRAMETWICE_CHROME) options.executablePath = process.env.FRAMETWICE_CHROME;
  else if (!existsSync(chromium.executablePath())) options.channel = 'chrome';
  try {
    return await chromium.launch(options);
  } catch (e) {
    throw Error(
      'Chrome could not start. Run npx playwright install chromium or set FRAMETWICE_CHROME.\n' +
        e.message.slice(0, 360),
    );
  }
}

async function openPage(browser, v, { allowRemote = false, timeout = 6500 } = {}) {
  const context = await browser.newContext({
    viewport: { width: v.width, height: v.height },
    deviceScaleFactor: v.scale,
    locale: v.lang === 'zh' ? 'zh-CN' : 'en-US',
    colorScheme: 'light',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    acceptDownloads: true,
  });
  try {
    if (!allowRemote) {
      await context.route('**/*', (route) => {
        const u = new URL(route.request().url());
        const localFile = v.url.protocol === 'file:' && u.protocol === 'file:';
        return localFile ||
          (v.url.protocol !== 'file:' && u.origin === v.url.origin) ||
          ['blob:', 'data:'].includes(u.protocol)
          ? route.continue()
          : route.abort();
      });
      await context.routeWebSocket('**/*', (ws) => {
        const u = new URL(ws.url());
        if (v.url.protocol !== 'file:' && u.host === v.url.host) ws.connectToServer();
        else ws.close();
      });
    }
    const page = await context.newPage();
    page.setDefaultTimeout(timeout);
    const response = await page.goto(v.url.href, { waitUntil: 'domcontentloaded', timeout: 20000 });
    invariant(!response || response.ok(), 'Page returned HTTP ' + response?.status());
    await settle(page, 110);
    return { page, context };
  } catch (err) {
    await context.close();
    throw err;
  }
}

async function settle(page, ms) {
  await page.evaluate(async () => {
    await Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 2500))]);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  if (ms) await delay(ms);
}

export async function inspect(browser, url, opts = {}) {
  const report = {};
  for (const key of Object.keys(views)) {
    const { page, context } = await openPage(browser, viewFor({}, url, key), opts);
    try {
      report[key] = await page.evaluate(() => {
        const clean = (x) => (x ?? '').replace(/\s+/g, ' ').trim().slice(0, 82);
        const visible = (e) =>
          e.getClientRects().length &&
          getComputedStyle(e).visibility !== 'hidden' &&
          (!e.closest('details:not([open])') || Boolean(e.closest('summary')));
        function path(e) {
          const parts = [];
          while (e && e.nodeType === 1) {
            if (e.id) {
              parts.unshift('#' + CSS.escape(e.id));
              break;
            }
            const tid = e.getAttribute('data-testid');
            if (tid && document.querySelectorAll('[data-testid=' + CSS.escape(tid) + ']').length === 1) {
              parts.unshift('[data-testid=' + CSS.escape(tid) + ']');
              break;
            }
            const tag = e.localName;
            const siblings = [...(e.parentElement?.children ?? [])].filter((k) => k.localName === tag);
            parts.unshift(
              tag + (siblings.length > 1 ? ':nth-of-type(' + (siblings.indexOf(e) + 1) + ')' : ''),
            );
            e = e.parentElement;
          }
          return parts.join(' > ');
        }
        const controls = [
          ...document.querySelectorAll('button,input,select,textarea,summary,a[href],[role="button"]'),
        ]
          .filter((e) => visible(e) && !e.disabled && !['password', 'file', 'hidden'].includes(e.type))
          .slice(0, 50)
          .map((e) => ({
            selector: path(e),
            kind: e.localName,
            label: clean(
              e.getAttribute('aria-label') ||
                e.labels?.[0]?.querySelector('span')?.textContent ||
                e.labels?.[0]?.textContent ||
                e.innerText ||
                e.getAttribute('placeholder') ||
                e.getAttribute('title'),
            ),
            ...(e.localName === 'select'
              ? {
                  options: [...e.options]
                    .slice(0, 14)
                    .map((o) => ({ value: o.value.slice(0, 60), label: clean(o.label) })),
                }
              : {}),
          }));
        const landmarks = [
          ...document.querySelectorAll(
            'main,h1,h2,section,article,output,[role="status"],[aria-live],[data-demo]',
          ),
        ]
          .filter(visible)
          .slice(0, 25)
          .map((e) => ({ selector: path(e), label: clean(e.getAttribute('aria-label') || e.innerText) }));
        return { title: clean(document.title), lang: document.documentElement.lang, controls, landmarks };
      });
    } finally {
      await context.close();
    }
  }
  return report;
}

const loc = (page, selector) => page.locator('css=' + selector);
async function unique(page, sel) {
  const el = loc(page, sel);
  await el.waitFor({ state: 'visible' });
  invariant((await el.count()) === 1, 'Expected one visible target for ' + sel);
  return el;
}

async function rect(el) {
  return el.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height };
  });
}

async function measure(page, sel) {
  const el = await unique(page, sel);
  return el.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return {
      x: r.x + scrollX,
      y: r.y + scrollY,
      w: r.width,
      h: r.height,
      width: e.clientWidth,
      height: e.clientHeight,
      overX: e.scrollWidth - e.clientWidth,
      overY: e.scrollHeight - e.clientHeight,
    };
  });
}

async function checkOne(page, check, v, download) {
  const { kind } = check;
  const expected = check.value === undefined ? null : pick(check.value, v.lang);
  if (kind === 'download') {
    invariant(download === expected, 'Expected a download named ' + expected + ' but got ' + download);
    return { kind, name: download };
  }
  const selector = pick(check.selector, v.key);
  const el = await unique(page, selector);
  const ok = async () => {
    if (kind === 'text') return (await el.innerText()).replace(/\s+/g, ' ').trim().includes(expected);
    if (kind === 'value') return (await el.inputValue()) === expected;
    if (kind === 'visible') return true;
    const m = await measure(page, selector);
    invariant(m.width > 0 && m.height > 0, selector + ' has no measurable text box');
    return kind === 'fits' ? m.overX <= 0 && m.overY <= 0 : m.overX > 0 || m.overY > 0;
  };
  const until = Date.now() + 2400;
  while (!(await ok())) {
    invariant(
      Date.now() < until,
      kind + ' failed at ' + selector + (expected ? ' (expected ' + JSON.stringify(expected) + ')' : ''),
    );
    await delay(90);
  }
  const box = await measure(page, selector);
  return {
    kind,
    selector,
    ...(['fits', 'overflow'].includes(kind)
      ? { width: box.width, overflowX: box.overX, overflowY: box.overY }
      : {}),
  };
}

async function act(page, a, el) {
  const type = await el.getAttribute('type');
  invariant(
    !['password', 'file'].includes(type?.toLowerCase()),
    'Use a demo account without password or file inputs',
  );
  if (a.kind === 'select') await el.selectOption({ value: a.value });
  if (a.kind === 'fill') await el.fill(a.value);
  if (a.kind === 'click') await el.click();
  if (a.kind === 'download') {
    const [dl] = await Promise.all([page.waitForEvent('download'), el.click()]);
    const failed = await dl.failure();
    invariant(!failed, 'Download failed. ' + failed);
    return dl.suggestedFilename();
  }
}

async function capture(page, v, anchor) {
  const { size, edges } = await page.evaluate(() => {
    const size = { w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight };
    // Crop around the glyphs, keeping only geometry and no user text.
    const edges = [];
    function mark(r) {
      if (r.width >= 2 && r.height >= 4)
        edges.push([r.left + scrollX, r.top + scrollY, r.right + scrollX, r.bottom + scrollY]);
    }
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walk.nextNode() && edges.length < 1400) {
      const node = walk.currentNode;
      if (
        !node.nodeValue.trim() ||
        node.parentElement.closest('script,style,option,template,[hidden],button,select,svg')
      )
        continue;
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) mark(r);
    }
    for (const el of [...document.querySelectorAll('button,select,input,textarea')].slice(0, 300))
      mark(el.getBoundingClientRect());
    return { size, edges };
  });
  // Keep long pages bounded. Store the offset so camera coordinates stay in CSS pixels.
  const w = Math.min(size.w, v.width),
    h = Math.min(size.h, Math.round(v.height * 2.2));
  const x = Math.max(0, Math.min(Math.round(anchor.x + anchor.w / 2 - w / 2), size.w - w));
  const y = Math.max(0, Math.min(Math.round(anchor.y + anchor.h / 2 - h / 2), size.h - h));
  const data = await page.screenshot({
    type: 'png',
    caret: 'hide',
    animations: 'disabled',
    fullPage: true,
    clip: { x, y, width: w, height: h },
    scale: 'device',
  });
  return {
    x,
    y,
    w,
    h,
    edges: edges.filter(([l, t, r, b]) => l < x + w && t < y + h && r > x && b > y),
    image: data.toString('base64'),
  };
}

// A fresh context per viewport isolates storage, cookies and downloads.
export async function shoot(browser, story, url, key, opts = {}) {
  const v = viewFor(story, url, key);
  const { page, context } = await openPage(browser, v, opts);
  const records = [];
  try {
    for (const [i, s] of story.shots.entries()) {
      try {
        const action = s.action;
        let before = null,
          hit = null,
          download = null;
        if (action) {
          const target = await unique(page, pick(action.target, key));
          await target.scrollIntoViewIfNeeded();
          await settle(page, 30);
          hit = await rect(target);
          if (opts.frames) before = await capture(page, v, hit);
          download = await act(page, action, target);
          await page.mouse.move(1, 1);
        }
        await settle(page, s.settleMs ?? 100);
        const checks = [];
        for (const c of s.expect) checks.push(await checkOne(page, c, v, download));
        const focus = await rect(await unique(page, pick(s.focus, key)));
        invariant(focus.w > 0 && focus.h > 0, 'Focus region is empty');
        const after = opts.frames ? await capture(page, v, focus) : null;
        records.push({ focus, hit, download, checks, before, after });
        opts.log?.(
          key +
            '  ' +
            (i + 1) +
            '/' +
            story.shots.length +
            '  ' +
            (action?.kind ?? 'show') +
            '  ' +
            checks.length +
            ' checks passed',
        );
      } catch (e) {
        throw Error(key + ' · shot ' + (i + 1) + ' · ' + s.caption[v.lang] + '\n' + e.message);
      }
    }
    return { view: v, records };
  } finally {
    await context.close();
  }
}
