import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout, clearTimeout } from 'node:timers';
import { Buffer } from 'node:buffer';
const executable = process.env.AEVUM_CHROMIUM_EXECUTABLE;
assert.ok(
  executable,
  'Set the path of independently installed Chromium; no Playwright package is used.',
);
const output = resolve('../../output/playwright/set24');
const profile = resolve(output, 'chromium-' + Date.now());
await mkdir(profile, { recursive: true });
const browser = spawn(
  executable,
  [
    '--headless=new',
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    '--user-data-dir=' + profile,
    '--ignore-certificate-errors',
    '--no-first-run',
    '--disable-background-networking',
    '--disable-component-update',
    'about:blank',
  ],
  { windowsHide: true, stdio: 'ignore' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let socket;
try {
  let port;
  for (let i = 0; i < 100; i++) {
    try {
      port = (
        await readFile(resolve(profile, 'DevToolsActivePort'), 'utf8')
      ).split('\n')[0];
      break;
    } catch {
      await sleep(100);
    }
  }
  assert.ok(port, 'Chromium debugging port unavailable.');
  const tabs = await (
    await globalThis.fetch(`http://127.0.0.1:${port}/json/list`)
  ).json();
  const tab = tabs.find((t) => t.type === 'page');
  assert.ok(tab);
  socket = new globalThis.WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  const violations = [],
    errors = [];
  socket.addEventListener('message', (event) => {
    const value = JSON.parse(event.data);
    if (value.id) {
      const item = pending.get(value.id);
      pending.delete(value.id);
      if (item) {
        clearTimeout(item.timer);
        if (value.error) item.reject(new Error('CDP request failed'));
        else item.resolve(value.result);
      }
    }
    if (value.method === 'Runtime.exceptionThrown')
      errors.push('Browser runtime exception');
    if (
      value.method === 'Log.entryAdded' &&
      value.params.entry.source === 'security' &&
      value.params.entry.level === 'error'
    )
      violations.push('Browser security policy violation');
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('CDP timeout: ' + method));
      }, 15000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    assert.ok(!r.exceptionDetails, 'Browser evaluation failed');
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Log.enable');
  await send(
    'Network.setCookie',
    JSON.parse(await readFile(resolve(output, 'browser-session.json'), 'utf8')),
  );
  const report = [];
  for (const width of [1440, 390, 320]) {
    await send('Emulation.setDeviceMetricsOverride', {
      width,
      height: 1000,
      deviceScaleFactor: 1,
      mobile: width < 500,
    });
    for (const path of [
      '/',
      '/account',
      '/journal',
      '/memories',
      '/goals',
      '/projects',
      '/search',
      '/today',
      '/timeline',
    ]) {
      await send('Page.navigate', { url: 'https://localhost:3443' + path });
      for (let i = 0; i < 100; i++) {
        if (
          await evaluate(
            "document.readyState === 'complete' && !!document.querySelector('main h1')",
          )
        )
          break;
        await sleep(100);
      }
      await sleep(400);
      const state = await evaluate(
        `({heading: document.querySelector('h1')?.textContent, overflow: document.documentElement.scrollWidth > innerWidth + 1, main: !!document.querySelector('main'), unsafe: !!window.injected, scripts: [...document.scripts].filter(s => !s.src && s.type !== 'application/ld+json').every(s => !!s.nonce), unnamed: [...document.querySelectorAll('button')].filter(b => !b.textContent.trim() && !b.getAttribute('aria-label')).length})`,
      );
      assert.ok(
        state.heading && state.main,
        `Missing semantic content on ${path}`,
      );
      assert.equal(
        state.overflow,
        false,
        `Horizontal overflow on ${path} at ${width}`,
      );
      assert.equal(state.unsafe, false);
      assert.equal(state.scripts, true, 'Missing production script nonce');
      assert.equal(state.unnamed, 0);
      await send('Input.dispatchKeyEvent', {
        type: 'keyDown',
        key: 'Tab',
        code: 'Tab',
        windowsVirtualKeyCode: 9,
      });
      await send('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: 'Tab',
        code: 'Tab',
        windowsVirtualKeyCode: 9,
      });
      assert.ok(
        await evaluate("document.activeElement?.tagName !== 'BODY'"),
        'Keyboard focus unavailable',
      );
      const screenshot = await send('Page.captureScreenshot', {
        format: 'png',
      });
      await writeFile(
        resolve(
          output,
          `${width}-${path === '/' ? 'chat' : path.slice(1)}.png`,
        ),
        Buffer.from(screenshot.data, 'base64'),
      );
      report.push({ path, width, ...state });
    }
  }
  const health = await evaluate(
    "fetch('/api/v1/health/ready').then(async r => ({status:r.status, cache:r.headers.get('cache-control'), body:await r.json()}))",
  );
  assert.equal(health.status, 200);
  assert.equal(health.cache, 'no-store');
  const waitFor = async (expression) => {
    for (let i = 0; i < 150; i++) {
      if (await evaluate(expression)) return;
      await sleep(100);
    }
    throw new Error('Browser flow condition timed out: ' + expression);
  };
  const navigate = async (path, selector) => {
    await send('Page.navigate', { url: 'https://localhost:3443' + path });
    await waitFor(
      `location.pathname === ${JSON.stringify(path)} && !!document.querySelector(${JSON.stringify(selector)})`,
    );
  };
  const click = async (text) => {
    await waitFor(
      `[...document.querySelectorAll('button')].some(b => b.textContent.trim() === ${JSON.stringify(text)} && !b.disabled)`,
    );
    await evaluate(
      `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)}).click()`,
    );
  };
  const fill = async (selector, value) => {
    await evaluate(
      `(() => {const e=document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)}); e.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
  };
  const escape = async () => {
    for (const type of ['keyDown', 'keyUp'])
      await send('Input.dispatchKeyEvent', {
        type,
        key: 'Escape',
        code: 'Escape',
        windowsVirtualKeyCode: 27,
      });
  };
  await navigate('/account', 'input[name="displayName"]');
  await fill('input[name="displayName"]', 'Synthetic browser edit');
  await click('Save profile');
  await waitFor("document.body.textContent.includes('Profile saved.')");
  await click('Reload profile');
  await waitFor(
    "document.querySelector('input[name=displayName]')?.value === 'Synthetic browser edit'",
  );
  for (const label of ['Delete all workspace data', 'Delete my account']) {
    await click(label);
    await waitFor("!!document.querySelector('dialog[open]')");
    assert.equal(
      await evaluate('document.activeElement.textContent.trim()'),
      'Cancel',
    );
    assert.equal(
      await evaluate(
        "[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.includes('Confirm permanent')).disabled",
      ),
      true,
    );
    await escape();
    await waitFor("!document.querySelector('dialog[open]')");
    assert.equal(
      await evaluate('document.activeElement.textContent.trim()'),
      label,
    );
  }
  await navigate('/', '.conversation-sidebar');
  await click('New conversation');
  await waitFor("!!document.querySelector('#message-input')");
  await fill('#message-input', 'Synthetic lavender preference');
  await click('Send message');
  await waitFor("document.body.textContent.includes('A local test response.')");
  await waitFor(
    "[...document.querySelectorAll('button')].some(b=>b.textContent.startsWith('Sources ('))",
  );
  await evaluate(
    "[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Sources (')).click()",
  );
  await waitFor("!!document.querySelector('.source-item')");
  assert.equal(await evaluate('!!window.injected'), false);
  await navigate('/search', '#search-query');
  await fill('#search-query', 'lavender');
  await click('Search');
  await waitFor("!!document.querySelector('.search-snippet')");
  const privateHeaders = await evaluate(
    "fetch('/account').then(r=>({cache:r.headers.get('cache-control'),csp:r.headers.get('content-security-policy'),frame:r.headers.get('x-frame-options')}))",
  );
  assert.ok(privateHeaders.cache.includes('no-store'));
  assert.ok(
    privateHeaders.csp.includes("'nonce-") &&
      !privateHeaders.csp.includes('unsafe-eval'),
  );
  assert.equal(privateHeaders.frame, 'DENY');
  await navigate('/account', 'input[name="displayName"]');
  await click('Sign out');
  await waitFor(
    "document.body.textContent.includes('Continue with Google') && !document.querySelector('input[name=displayName]')",
  );
  const svg = await evaluate(
    "fetch('/_next/image?url=%2Ficon.svg&w=64&q=75').then(r => r.status)",
  );
  assert.ok([400, 404].includes(svg), 'Unexpected SVG optimizer exposure');
  assert.equal(violations.length, 0, 'Production CSP violations');
  assert.equal(errors.length, 0, 'Browser runtime errors');
  await writeFile(
    resolve(output, 'browser-report.json'),
    JSON.stringify(
      {
        providerFree: true,
        chromiumOnly: true,
        report,
        health,
        svgOptimizerStatus: svg,
        violations,
        errors,
        flows: [
          'profile save/reload',
          'privacy safe focus/disabled confirmation/Escape/return',
          'fake Chat persistence/Sources',
          'lexical Search',
          'sign-out clears profile',
        ],
        privateHeaders,
      },
      null,
      2,
    ),
  );
  console.log(
    `Chromium acceptance passed: ${report.length} route/viewport checks.`,
  );
} finally {
  socket?.close();
  browser.kill();
}
