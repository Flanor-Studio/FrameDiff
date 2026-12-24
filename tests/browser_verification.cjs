/**
 * End-to-end browser verification for FrameDiff Inspector.
 * Uses native Chrome DevTools Protocol (CDP) to drive headless Chromium,
 * executes the complete user journey against real social-game-3d capture bundles,
 * and saves desktop & mobile screenshots.
 */

const { execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const { once } = require('node:events');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

async function getFreePort() {
  const s = net.createServer();
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const port = s.address().port;
  await new Promise((r) => s.close(r));
  return port;
}

async function waitForUrl(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await delay(200);
  }
  throw new Error(`Timeout waiting for URL: ${url}`);
}

class CDPPage {
  constructor(ws, targetId, cdpUrl) {
    this.ws = ws;
    this.targetId = targetId;
    this.cdpUrl = cdpUrl;
    this.pending = new Map();
    this.id = 0;
    this.consoleLogs = [];
    this.errors = [];

    ws.onmessage = ({ data }) => {
      const packet = JSON.parse(data);
      if (packet.id && this.pending.has(packet.id)) {
        const { resolve, reject, timer } = this.pending.get(packet.id);
        clearTimeout(timer);
        this.pending.delete(packet.id);
        if (packet.error) reject(new Error(JSON.stringify(packet.error)));
        else resolve(packet.result);
      }
      if (packet.method === 'Runtime.consoleAPICalled') {
        const text = packet.params.args.map((a) => a.value || a.description || '').join(' ');
        this.consoleLogs.push(text);
      }
      if (packet.method === 'Runtime.exceptionThrown') {
        this.errors.push(packet.params.exceptionDetails);
      }
    };
  }

  static async open(cdpUrl, url, width = 1440, height = 900) {
    const versionRes = await fetch(`${cdpUrl}/json/version`);
    const version = await versionRes.json();
    const browserWs = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((r, j) => { browserWs.onopen = r; browserWs.onerror = j; });

    const createReq = JSON.stringify({ id: 1, method: 'Target.createTarget', params: { url: 'about:blank', newWindow: true } });
    const createdTargetId = await new Promise((resolve) => {
      browserWs.onmessage = ({ data }) => {
        const res = JSON.parse(data);
        if (res.id === 1) resolve(res.result.targetId);
      };
      browserWs.send(createReq);
    });
    browserWs.close();

    const targetsRes = await fetch(`${cdpUrl}/json/list`);
    const targets = await targetsRes.json();
    const target = targets.find((t) => t.id === createdTargetId);

    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });

    const page = new CDPPage(ws, target.id, cdpUrl);
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await page.send('Page.navigate', { url });
    return page;
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.id;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout calling ${method}`));
      }, 30000);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result.value;
  }

  async until(expression, timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        const val = await this.eval(expression);
        if (val) return val;
      } catch {}
      await delay(150);
    }
    throw new Error(`Timed out waiting for condition: ${expression}`);
  }

  async click(selector) {
    await this.until(`!!document.querySelector(${JSON.stringify(selector)})`);
    await this.eval(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true, view: window}))`);
  }

  async type(selector, text) {
    await this.until(`!!document.querySelector(${JSON.stringify(selector)})`);
    await this.eval(`
      (() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        el.value = ${JSON.stringify(text)};
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);
  }

  async setViewport(width, height, isMobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: isMobile });
  }

  async screenshot(outputPath) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outputPath, Buffer.from(res.data, 'base64'));
  }

  async close() {
    this.ws.close();
    try {
      await fetch(`${this.cdpUrl}/json/close/${this.targetId}`);
    } catch {}
  }
}

function findChromium() {
  if (process.env.CHROMIUM_BIN && fs.existsSync(process.env.CHROMIUM_BIN)) {
    return process.env.CHROMIUM_BIN;
  }
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
  }
  const candidates = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    path.join(os.homedir(), '.local/bin/chromium'),
    '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  try {
    const which = require('node:child_process')
      .execSync('which chromium || which google-chrome || which chrome', { encoding: 'utf8' })
      .trim();
    if (which && fs.existsSync(which)) return which;
  } catch {}
  throw new Error('Chromium binary not found. Set CHROMIUM_BIN or CHROME_BIN environment variable.');
}

function resolveGobsCommand(projectDir, serverPort) {
  const customBin = process.env.FRAMEDIFF_BIN;
  if (customBin) {
    return {
      cmd: customBin,
      args: ['ui', '--project', projectDir, '--port', String(serverPort), '--no-open'],
    };
  }
  try {
    const whichGobs = require('node:child_process')
      .execSync('which framediff', { encoding: 'utf8' })
      .trim();
    if (whichGobs && fs.existsSync(whichGobs)) {
      return {
        cmd: whichGobs,
        args: ['ui', '--project', projectDir, '--port', String(serverPort), '--no-open'],
      };
    }
  } catch {}
  return {
    cmd: 'uv',
    args: ['run', 'framediff', 'ui', '--project', projectDir, '--port', String(serverPort), '--no-open'],
  };
}

function generateFixtures(targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  const observerJson = {
    schema_version: 1,
    project_id: 'test-fixture-project',
    artifact_dir: '.game-observer',
    capture: { mode: 'folder', source_dir: 'status-visuals' },
    adapter_command: [process.execPath, 'replay-adapter.cjs'],
  };
  fs.writeFileSync(path.join(targetDir, 'observer.json'), JSON.stringify(observerJson, null, 2));
  fs.mkdirSync(path.join(targetDir, 'status-visuals'));
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'visual-history', 'game.png'),
    path.join(targetDir, 'status-visuals', 'status-home.png'));

  const capturesDir = path.join(targetDir, '.game-observer', 'captures');
  fs.mkdirSync(capturesDir, { recursive: true });

  const tempMedia = path.join(os.tmpdir(), `framediff-media-${Date.now()}`);
  fs.mkdirSync(tempMedia, { recursive: true });
  const vid1 = path.join(tempMedia, 'vid1.mp4');
  const vid2 = path.join(tempMedia, 'vid2.mp4');

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=2:size=1440x900:rate=20',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=1000:duration=2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      vid1,
    ],
    { stdio: 'ignore' }
  );

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=duration=2:size=1440x900:rate=20',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=1000:duration=2',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      vid2,
    ],
    { stdio: 'ignore' }
  );

  function createCapture(capId, vidSrc, scenario, extraEvents = []) {
    const capPath = path.join(capturesDir, capId);
    fs.mkdirSync(capPath, { recursive: true });
    fs.copyFileSync(vidSrc, path.join(capPath, 'video.mp4'));

    const manifest = {
      schema_version: 1,
      capture_id: capId,
      project_id: 'test-fixture-project',
      scenario: scenario,
      resolution: [1440, 900],
      time_sync: {
        event_clock: 'video_relative',
        precision_ms: 50,
        event_offset_ms: 0,
      },
      frames: [
        { frame_index: 0, sim_tick: 0, sim_time_ms: 0, encoded_pts_ms: 0 },
        { frame_index: 12, sim_tick: 36, sim_time_ms: 600, encoded_pts_ms: 600 },
      ],
    };
    fs.writeFileSync(path.join(capPath, 'manifest.json'), JSON.stringify(manifest, null, 2));

    const events = [
      {
        timestamp_ms: 0,
        sim_tick: 0,
        sim_time_ms: 0,
        event: 'entered_square_clocks_reset',
        data: { spawn_x: 0, spawn_z: 12.5 },
      },
      {
        timestamp_ms: 600,
        sim_tick: 36,
        sim_time_ms: 600,
        event: 'fountain_observed',
        data: { landmark: 'fountain' },
      },
      ...extraEvents,
    ];
    fs.writeFileSync(
      path.join(capPath, 'events.jsonl'),
      events.map((e) => JSON.stringify(e)).join('\n') + '\n'
    );

    const runtime = {
      objects: {
        fountain: { active: true, color: '#00aaff' },
      },
    };
    fs.writeFileSync(path.join(capPath, 'runtime.json'), JSON.stringify(runtime, null, 2));
  }

  createCapture('cap_0001_820703', vid1, 'spawn_square');
  createCapture('cap_0002_863273', vid2, 'spawn_square');
  createCapture('cap_0003_placeholder', vid1, 'test_square');

  // Keep clip completion independent of the headless browser's audio device.
  execFileSync('ffmpeg', ['-v', 'error', '-i', vid2, '-an', '-c:v', 'copy',
    path.join(targetDir, 'replay-recording.mp4')]);
  fs.writeFileSync(path.join(targetDir, 'replay-adapter.cjs'), String.raw`
const fs = require('node:fs');
const path = require('node:path');
const request = JSON.parse(fs.readFileSync(0, 'utf8'));
const output = request.output_dir;
fs.copyFileSync('replay-recording.mp4', path.join(output, 'video.mp4'));
fs.writeFileSync(path.join(output, 'manifest.json'), JSON.stringify({
  capture_id: path.basename(output), project_id: 'test-fixture-project', build: 'browser-replay-build',
  time_sync: {event_clock: 'video_relative'},
}));
const controls = {
  menu: {'settings': 'settings', 'configure:audio': 'settings', 'play': 'level'},
  settings: {'back': 'menu', 'refresh': 'settings'},
  level: {},
};
const events = [];
let screen = 'menu';
function event(name, timestamp_ms, data) {
  events.push({event: 'replay.' + name, timestamp_ms, data});
}
function observe(timestamp) {
  event('view', timestamp, {screen, controls: Object.keys(controls[screen]).map((id, i) => ({
    id, rect: [100, 100 + i * 120, 300, 100],
  }))});
}
observe(100);
for (const [i, {input}] of request.parameters.steps.entries()) {
  event('input', 200 + i * 500, {input});
  screen = controls[screen][input];
  observe(600 + i * 500);
}
fs.writeFileSync(path.join(output, 'events.jsonl'), events.map(event => JSON.stringify(event)).join('\n'));
console.log(JSON.stringify({ok: true, operation: request.operation}));
`);
  const back = {input: 'back', target: 'menu', label: 'Back'};
  fs.writeFileSync(path.join(targetDir, 'replay.json'), JSON.stringify({
    schema_version: 1, start: 'menu',
    views: {
      menu: {screen: 'menu', label: 'Main menu'},
      settings: {screen: 'settings', label: 'Settings'},
      level: {screen: 'level', label: 'Level 1'},
    },
    journeys: {
      settings: [{input: 'settings', target: 'settings', label: 'Open settings'}, back],
      audio: [{input: 'configure:audio', target: 'settings', label: 'Configure audio'},
        {input: 'refresh', target: 'settings', label: 'Refresh'}, back],
      play: [{input: 'play', target: 'level', label: 'Play game'}],
    },
  }));
  fs.rmSync(tempMedia, { recursive: true, force: true });
}

function projectCli(projectDir, framediff) {
  const prefix = framediff.args.slice(0, framediff.args.indexOf('ui'));
  return (...args) => JSON.parse(execFileSync(framediff.cmd, [...prefix, '--project', projectDir, ...args],
    {encoding: 'utf8'})).data;
}

async function verifyRecordedRoutes(page, projectDir, framediff) {
  const navigate = hash => page.eval(`location.hash = ${JSON.stringify(hash)}`);
  const isState = (key, label) =>
    `location.hash === '#/replay?view=${key}' &&
    document.querySelector('.replay-breadcrumb [aria-current="page"]')?.textContent === '${label}' &&
    document.querySelector('.replay-stage img')?.naturalWidth > 0`;
  const graphReady = `document.querySelectorAll('.route-card img').length === 3 &&
    [...document.querySelectorAll('.route-card img')].every(img => img.naturalWidth > 0)`;
  const press = async (key, keyCode) => {
    const event = {key, code: key, windowsVirtualKeyCode: keyCode};
    await page.send('Input.dispatchKeyEvent', {...event, type: 'rawKeyDown'});
    await page.send('Input.dispatchKeyEvent', {...event, type: 'keyUp'});
  };
  const openRouteByKeyboard = async href => {
    await page.eval("document.querySelector('.route-panel').focus()");
    for (let tab = 0; tab < 20; tab++) {
      await press('Tab', 9);
      if (await page.eval(`document.activeElement?.getAttribute('href') === ${JSON.stringify(href)}`)) {
        await press('Enter', 13);
        return;
      }
    }
    throw Error(`Route link was not reachable by keyboard: ${href}`);
  };
  await navigate('#/map');
  await page.until(`document.querySelector('.map-modes a[aria-current]')?.textContent === 'Visual history' &&
    document.body.innerText.includes('No mapped subjects yet')`);
  await page.click('.map-modes a[href="#/map?mode=routes"]');
  await page.until("document.body.innerText.includes('Run framediff replay capture')");

  const replay = projectCli(projectDir, framediff)('replay', 'capture');
  await navigate('#/map');
  await page.until(`document.querySelector('.route-start')?.closest('a').textContent === 'Main menuStart' &&
    document.querySelectorAll('.route-card[href="#/replay?view=menu"]').length === 1 &&
    document.querySelector('.recorded-build')?.textContent.includes('browser-replay-build') &&
    document.querySelector('.route-action[href="#/replay?view=menu&input=play"]')?.title ===
      'Play game · Main menu → Level 1' &&
    document.querySelector('.route-returns a[href="#/replay?view=settings&input=back"]')?.title ===
      'Back · Settings → Main menu' &&
    document.querySelectorAll('.route-line').length === 3 &&
    document.querySelectorAll('.route-returns a[href="#/replay?view=settings&input=refresh"]').length === 1 &&
    new Set([...document.querySelectorAll('.route-line')].map(path => path.getAttribute('d'))).size === 3`);
  await page.until(`(() => {
    const nodes = [...document.querySelectorAll('.route-node')];
    const panel = document.querySelector('.route-panel');
    return panel.scrollWidth > panel.clientWidth &&
      document.documentElement.scrollWidth === document.documentElement.clientWidth &&
      nodes[0].offsetLeft < nodes[1].offsetLeft && nodes[1].offsetLeft === nodes[2].offsetLeft;
  })()`);
  await page.setViewport(1440, 900);
  await page.until(graphReady);

  await openRouteByKeyboard('#/replay?view=settings');
  await page.until(isState('settings', 'Settings'));
  await page.type('.replay-directory input', 'level');
  await page.until("document.querySelectorAll('.replay-directory li:not([hidden])').length === 1");
  await page.click('.replay-hotspot[aria-label="Back"]');
  await page.until("document.querySelector('.replay-stage video')?.currentTime > 0");
  await page.until(isState('menu', 'Main menu'));

  await navigate('#/map?mode=routes');
  await page.until(graphReady);
  await openRouteByKeyboard('#/replay?view=menu&input=configure%3Aaudio');
  await page.until("location.hash.endsWith('input=configure%3Aaudio') && document.querySelector('.replay-stage video')?.currentTime > 0");
  await page.until(isState('settings', 'Settings'));

  // A direct self-loop permalink may enter the player without autoplay permission.
  await page.eval(`
    window.fixturePlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('Autoplay blocked', 'NotAllowedError'));
  `);
  await navigate('#/replay?view=settings&input=refresh');
  await page.until(`document.querySelector('.replay-stage video')?.controls &&
    document.querySelector('.replay-page [role=status]')?.textContent === 'Press Play to watch Refresh.'`);
  await page.eval(`
    HTMLMediaElement.prototype.play = window.fixturePlay;
    document.querySelector('.replay-stage video').play();
  `);
  await page.until(isState('settings', 'Settings'));
  await page.click('.replay-hotspot[aria-label="Refresh"]');
  await page.until("document.querySelector('.replay-stage video')?.currentTime > 0");
  await page.until(isState('settings', 'Settings'));

  await navigate('#/replay?view=settings&input=removed');
  await page.until(`document.querySelector('.replay-stage img')?.alt === 'Settings' &&
    document.querySelector('.replay-page [role=status]')?.textContent.includes('no longer recorded')`);

  const published = path.join(projectDir, '.game-observer', 'replay.json');
  const originalReplay = fs.readFileSync(published);
  replay.views.settings.actions.find(action => action.input === 'back').clip = 'missing-replay-clip';
  fs.writeFileSync(published, JSON.stringify(replay));
  await navigate('#/replay?view=settings&input=back');
  await page.until("document.querySelector('.replay-page [role=status]')?.textContent.includes('Playback failed')");
  await page.click('.replay-controls a[href="#/replay?view=menu"]');
  await page.until(isState('menu', 'Main menu'));
  fs.writeFileSync(published, originalReplay);

  await page.eval(`
    const fetchReplay = window.fetch;
    window.fetch = (...args) => {
      if (args[0] !== '/api/v1/replay') return fetchReplay(...args);
      window.fetch = fetchReplay;
      return Promise.resolve(new Response(null, {status: 503}));
    };
  `);
  await navigate('#/map');
  await page.until(`document.querySelector('.recorded-routes .notice-box')?.textContent.includes('503') &&
    !!document.querySelector('.map-modes a[href="#/map?mode=history"]')`);
  await page.click('.recorded-routes button');
  await page.until(graphReady);
  console.log('[Browser Verification] Recorded routes, keyboard navigation, replay links, fallbacks and playback passed.');
}

async function verifyVisualHistory(page, projectDir, framediff, screenshotsDir) {
  const cli = projectCli(projectDir, framediff);
  for (const name of ['release', 'candidate']) {
    cli('history', 'apply', path.join(__dirname, 'fixtures', 'visual-history', name + '.json'));
  }
  await page.eval("location.hash = ''");
  await page.until("document.querySelector('#nav-overview[aria-current]') && document.body.innerText.includes('3 subjects without evidence')");
  await page.type('select[aria-label="Baseline"]', 'main');
  await page.until("document.querySelectorAll('.history-items li').length === 3 && document.body.innerText.includes('4 checked')");
  await page.click('.map-modes a[href="#/map?mode=history"]');
  await page.until(`document.querySelector('.map-modes a[aria-current]')?.textContent === 'Visual history' &&
    !!document.querySelector('select[aria-label=Revision]')`);
  await page.until("document.querySelector('svg foreignObject img')?.naturalWidth > 0");
  const transition = cli('history', 'show', 'finish', '--rev', 'release-1');
  await page.eval("location.hash = '#/map?rev=release-1'");
  await page.click('svg a[aria-label^="Finish level,"]');
  await page.until("document.querySelector('.history-drawer video')?.readyState >= 1");
  const expected = transition.observation.id;
  await page.until(`new URLSearchParams(location.hash.split('?')[1]).get('obs') === ${JSON.stringify(expected)}`);
  await page.eval("document.querySelector('.history-drawer video').play()");
  await page.until("document.querySelector('video').currentTime >= 0.4");
  await page.eval("document.querySelector('select[aria-label=Revision]').value='feature'; document.querySelector('select[aria-label=Revision]').dispatchEvent(new Event('change'))");
  await page.until("document.querySelector('.history-gap')?.textContent.includes('Inherited from release-1')");
  await page.eval("location.hash = '#/map?rev=feature&view=list'");
  await page.until("[...document.querySelectorAll('.subject-list a')].some(a => a.textContent === 'Results')");
  await page.eval("[...document.querySelectorAll('.subject-list a')].find(a => a.textContent === 'Results').click()");
  await page.until("document.querySelector('.history-drawer h2')?.textContent === 'Results'");
  await page.eval("document.querySelector('select[aria-label=Revision]').value='release-1'; document.querySelector('select[aria-label=Revision]').dispatchEvent(new Event('change'))");
  await page.until("document.querySelector('.history-drawer h2')?.textContent === 'Victory'");
  await page.eval("[...document.querySelectorAll('.subject-list a')].find(a => a.textContent === 'Reward glow').click()");
  await page.until("[...document.querySelectorAll('.history-actions a')].some(a => a.textContent === 'Next frame')");
  await page.eval("[...document.querySelectorAll('.history-actions a')].find(a => a.textContent === 'Next frame').click()");
  await page.until("document.querySelector('.history-drawer > img')?.naturalWidth === 96");
  const bookmark = await page.eval("location.href");
  await page.send('Page.reload');
  await page.until("document.querySelector('.history-drawer > img')?.naturalWidth === 96");
  if (await page.eval("location.href") !== bookmark) throw Error('Frame permalink changed after reload');
  await page.eval("[...document.querySelectorAll('.history-actions a')].find(a => a.textContent === 'Crop to region').click()");
  await page.until("document.querySelector('.history-drawer > img')?.naturalWidth === 16");
  await page.eval(`
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (!this.download) click.call(this);
    };
    const original = URL.createObjectURL;
    URL.createObjectURL = blob => {
      blob.text().then(svg => { window.exportedMap = svg; });
      return original(blob);
    };
    [...document.querySelectorAll('button')].find(b => b.textContent === 'Export diagram').click();
  `);
  await page.until(`window.exportedMap?.includes("release-1") &&
    window.exportedMap?.includes("Coverage") &&
    !new DOMParser().parseFromString(window.exportedMap, "image/svg+xml").querySelector("parsererror")`);
  console.log('[Browser Verification] Visual history navigation, playback, frame links and SVG export passed.');

  const base = cli('history', 'show', 'game', '--rev', 'main');
  const mainApproval = cli('history', 'review', 'main', 'release-1', 'approve', base.observation.id,
    '--reviewer', 'Release reviewer', '--reason', 'Released gameplay', '--expected');
  const feature = cli('history', 'show', 'game', '--rev', 'feature');
  const params = new URLSearchParams({rev:'feature', subject:feature.id, variant:feature.observation.variant_key,
    compare:'approved', against:'main'});
  await page.eval(`location.hash = ${JSON.stringify('#/map?' + params)}`);
  await page.until("document.querySelector('.history-native-pair img')?.naturalWidth === 96");
  await page.eval("document.querySelector('select[aria-label=\"Pixel view\"]').value='diff'; document.querySelector('select[aria-label=\"Pixel view\"]').dispatchEvent(new Event('change'))");
  await page.until("document.querySelector('.history-native-pair img')?.src.includes('/history/pixels/') && document.querySelector('.history-native-pair img')?.naturalWidth === 96");
  await page.eval(`
    const form = document.querySelector('.history-drawer .history-review form');
    const action = form.querySelector('select[aria-label="Review action"]');
    action.value = 'approve';
    action.dispatchEvent(new Event('change'));
    form.querySelector('input[aria-label=Reviewer]').value = 'Feature reviewer';
    form.querySelector('textarea[aria-label="Decision reason"]').value = 'Verified branch evidence';
    form.requestSubmit();
  `);
  await page.until("document.querySelector('.history-review[open]')?.textContent.includes('Verified branch evidence')");
  const decisionLink = await page.eval('location.href');
  await page.send('Page.reload');
  await page.until("document.querySelector('.history-review[open]')?.textContent.includes('Verified branch evidence')");
  if (await page.eval('location.href') !== decisionLink) throw Error('Decision permalink changed after reload');
  const approved = cli('history', 'approved', 'main', 'game', '--variant', feature.observation.variant_key);
  if (approved.reference.id !== mainApproval.id) throw Error('Feature approval changed the main reference');
  console.log('[Browser Verification] Approved comparison, native diff, branch review and immutable decision links passed.');
  await page.setViewport(390, 844, true);
  const reviewParams = new URLSearchParams({branch:'feature', rev:feature.observation.revision,
    obs:feature.observation.id, baseObs:base.observation.id});
  await page.eval(`location.hash = ${JSON.stringify('#/review?' + reviewParams)}`);
  await page.until("document.querySelector('.review-evidence img')?.naturalWidth === 96");
  await page.until("document.querySelector('.review-diff img')");
  await page.eval("document.querySelector('.review-diff').open = true");
  await page.until("document.querySelector('.review-diff img')?.naturalWidth > 0");
  await page.eval("document.querySelector('.review-evidence button[title^=Show]').click()");
  await page.until("document.querySelector('.review-media.media-native')");
  await page.send('Page.reload');
  await page.until("document.querySelectorAll('.review-evidence figure').length === 2");
  await page.until("document.querySelector('.review-info')?.open === false");
  if (!await page.eval("[...document.querySelectorAll('.review-media figure')].every(figure => figure.getBoundingClientRect().right <= innerWidth)")) {
    throw Error('Review media overflowed the phone viewport');
  }
  await page.screenshot(path.join(screenshotsDir, '06_mobile_review.png'));
  await page.setViewport(1440, 900, false);
  await page.send('Page.reload');
  await page.until("document.querySelector('.review-info')?.open === true");
  await page.screenshot(path.join(screenshotsDir, '07_desktop_review.png'));
  console.log('[Browser Verification] Review reopened a pinned pair and displayed native diff regions.');

  const repeat = cli('observe', 'game', '--rev', feature.observation.revision, '--run', 'review-repeat',
    '--file', path.join(__dirname, 'fixtures', 'visual-history', 'game.png')).observations[0];
  const featureApproval = cli('history', 'approved', 'feature', 'game', '--variant', feature.observation.variant_key);
  cli('history', 'review', 'feature', feature.observation.revision, 'request_changes', repeat,
    '--reviewer', 'Feature reviewer', '--reason', 'Recheck the evidence', '--expected', featureApproval.reference.id);
  await page.eval("location.hash = '#/review?branch=feature'");
  await page.until(`new URLSearchParams(location.hash.split('?')[1]).get('obs') === ${JSON.stringify(repeat)}`);
  await page.until("document.querySelector('.review-info')?.textContent.includes('request changes')");

  function submitMotion(revision, parent, firstBright, subjects = []) {
    const video = path.join(projectDir, revision + '.mp4');
    const submission = path.join(projectDir, revision + '.json');
    const frames = Buffer.concat(Array.from({length:10}, (_, i) =>
      Buffer.alloc(16 * 16 * 3, i === firstBright || i === firstBright + 1 ? 255 : 0)));
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', '16x16',
      '-r', '10', '-i', '-', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video], {input:frames});
    fs.writeFileSync(submission, JSON.stringify({revision, parents:[parent], subjects,
      observations:[{subject:'delay', file:path.basename(video), at_ms:0, end_ms:900}]}));
    return cli('history', 'apply', submission);
  }
  const motionBase = submitMotion('motion-base', 'release-1', 3, [{key:'delay', kind:'effect', label:'Delay'}]);
  submitMotion('motion-head', 'motion-base', 6);
  const motionParams = new URLSearchParams({rev:'motion-head', subject:motionBase.subjects[0],
    compare:'pair', against:'motion-base'});
  await page.eval(`location.hash = ${JSON.stringify('#/map?' + motionParams)}`);
  await page.type('select[aria-label="Motion alignment"]', 'manual');
  await page.type('input[aria-label="Baseline anchor (ms)"]', '100');
  await page.type('input[aria-label="Candidate anchor (ms)"]', '200');
  await page.click('.history-comparison form input[type=checkbox]');
  await page.type('input[aria-label="Manual anchor label"]', 'Input in original recording');
  await page.eval("document.querySelector('select[aria-label=\"Motion alignment\"]').form.requestSubmit()");
  await page.until("document.querySelector('.history-comparison')?.textContent.includes('Candidate onset shift 200 ms')");
  await page.until("document.querySelectorAll('.history-comparison svg polyline').length === 2");
  console.log('[Browser Verification] Motion alignment exposed a 200 ms input-to-effect shift.');
}

async function verifyOverview(page, projectDir, framediff, screenshotsDir) {
  const cli = projectCli(projectDir, framediff);
  const home = path.join(projectDir, 'status-visuals', 'status-home.png');
  const shop = path.join(projectDir, 'status-visuals', 'status-shop.png');
  fs.copyFileSync(home, shop);
  cli('snapshot', '--rev', 'status-browser', '--branch', 'inspector');
  await page.eval("location.hash = '#/map?mode=diff&rev=status-browser'");
  await page.click('[data-bucket="added"]');
  await page.until("document.querySelector('[data-bucket=added]')?.getAttribute('aria-pressed') === 'true'");
  await page.until("document.querySelector('.status-card-added .status-card-key')?.textContent === 'status-home'");
  await page.click('.status-card-added .status-card-actions a');
  await page.until("document.querySelector('.diff-placeholder')?.textContent === 'No baseline'");
  await page.click('.diff-controls .btn-primary');
  await page.until("document.querySelector('.diff-stage header p')?.textContent.includes('status-shop')");
  await page.until(`(async () => {
    const status = await fetch('/api/v1/status?head=status-browser').then(r => r.json());
    return status.items?.some(item => item.key === 'status-home' && item.approved)
      && status.items.some(item => item.key === 'status-shop' && !item.approved);
  })()`);
  await page.click('.diff-controls .btn-primary');
  await page.until("document.querySelector('.diff-stage [role=status]')?.textContent.includes('All eligible')");
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', shop, '-vf', 'hue=s=0', home]);
  cli('snapshot', '--rev', 'status-modified', '--branch', 'inspector');
  await page.eval("location.hash = '#/map?mode=diff&rev=status-modified'");
  await page.click('.status-card-modified .status-card-actions a');
  await page.until(`document.querySelectorAll('.diff-stage img').length === 2 &&
    [...document.querySelectorAll('.diff-stage img')].every(img => img.naturalWidth > 0)`);
  await page.until(`(() => {
    const [before, after] = document.querySelectorAll('.diff-stage img');
    return before.src !== after.src && before.getBoundingClientRect().right <= after.getBoundingClientRect().left;
  })()`);
  await page.screenshot(path.join(screenshotsDir, '08_desktop_diff.png'));
  await page.click('.diff-stage .media-viewport-tools button:last-child');
  await page.until("!!document.querySelector('.diff-stage .media-native')");
  await page.setViewport(390, 844, true);
  await page.until("document.documentElement.scrollWidth <= innerWidth");
  await page.click('.diff-stage .media-viewport-tools button:first-child');
  await page.screenshot(path.join(screenshotsDir, '09_mobile_diff.png'));
  await page.setViewport(1440, 900);
  await page.click('.diff-sidebar a');
  await page.until("!!document.querySelector('.status-actions')");
  await page.eval(`[...document.querySelectorAll('.status-actions button')]
    .find(button => button.textContent === 'Re-capture').click()`);
  await page.until(`(async () => {
    const activity = await fetch('/api/v1/operations').then(r => r.json());
    return activity.operations?.some(item => item.name === 'snapshot' && item.caller === 'ui' && item.status === 'succeeded');
  })()`);
  console.log('[Browser Verification] Overview filtering, approval, and snapshot jobs passed.');
}

async function main() {
  let createdTempProject = null;
  let projectDir = process.env.PROJECT_DIR;
  if (!projectDir || !fs.existsSync(projectDir)) {
    console.log('[Browser Verification] Generating self-contained test fixtures...');
    projectDir = fs.mkdtempSync(path.join(os.tmpdir(), 'framediff-fixtures-'));
    createdTempProject = projectDir;
    generateFixtures(projectDir);
  }

  const tempScreenshots = process.env.SCREENSHOTS_DIR ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'framediff-screenshots-'));
  const screenshotsDir = process.env.SCREENSHOTS_DIR || tempScreenshots;
  fs.mkdirSync(screenshotsDir, { recursive: true });

  console.log('[Browser Verification] 1. Starting framediff ui server...');
  const serverPort = await getFreePort();
  const cdpPort = await getFreePort();

  const gobsCmd = resolveGobsCommand(projectDir, serverPort);
  console.log(`[Browser Verification] Launching server: ${gobsCmd.cmd} ${gobsCmd.args.join(' ')}`);

  const baseUrl = `http://127.0.0.1:${serverPort}`;
  function startServer() {
    const proc = spawn(gobsCmd.cmd, gobsCmd.args, {
      cwd: path.resolve(__dirname, '..'),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    proc.stderr.on('data', (d) => process.stderr.write(`[framediff stderr] ${d}`));
    proc.stdout.on('data', (d) => process.stdout.write(`[framediff stdout] ${d}`));
    return proc;
  }

  let gobsProc = startServer();
  await waitForUrl(`${baseUrl}/api/v1/session`);
  console.log(`[Browser Verification] framediff ui server is ready at ${baseUrl}`);

  console.log('[Browser Verification] 2. Launching headless Chromium with CDP...');
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'framediff-verify-'));
  const chromiumBin = findChromium();
  console.log(`[Browser Verification] Using Chromium: ${chromiumBin}`);
  const browserProc = spawn(
    chromiumBin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-extensions',
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profileDir}`,
      'about:blank',
    ],
    { stdio: 'pipe' }
  );

  const cdpUrl = `http://127.0.0.1:${cdpPort}`;
  await waitForUrl(`${cdpUrl}/json/version`);
  console.log('[Browser Verification] Chromium is ready.');

  let page = null;
  try {
    page = await CDPPage.open(cdpUrl, `${baseUrl}/#/captures`, 1440, 900);
    console.log('[Browser Verification] 3. Navigated to Captures List.');

    // Wait for real captures to load
    await page.until("document.querySelectorAll('table.data-table tbody tr').length >= 3");
    console.log('[Browser Verification] Discovered real captures in browser list.');

    for (const [value, background] of [['light', 'rgb(247, 246, 244)'], ['dark', 'rgb(23, 22, 24)']]) {
      await page.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value}]});
      await page.until(`matchMedia('(prefers-color-scheme: ${value})').matches &&
        getComputedStyle(document.body).backgroundColor === ${JSON.stringify(background)}`);
    }
    console.log('[Browser Verification] Inspector followed both system appearance preferences.');

    // Screenshot 1: Desktop Captures List
    const ss1 = path.join(screenshotsDir, '01_desktop_captures_list.png');
    await page.screenshot(ss1);
    console.log(`[Browser Verification] Saved: ${ss1}`);

    // Navigate to capture detail: cap_0001_820703
    console.log('[Browser Verification] 4. Navigating to Capture Detail cap_0001_820703...');
    await page.send("Page.navigate", { url: `${baseUrl}/captures/cap_0001_820703?t=600` });
    await page.until("Math.abs(document.querySelector('video')?.currentTime - 0.6) < 0.05");
    await page.eval("window.initialVideo = document.querySelector('video'); true");
    await page.click('#fit-zoom-btn');
    await page.until("window.initialVideo === document.querySelector('video') && initialVideo.style.objectFit === 'none'");
    await page.click('#fit-zoom-btn');

    // Seek to 600ms and click event
    console.log('[Browser Verification] 5. Interacting with timeline and fountain_observed event...');
    await page.click(".tab-btn[data-tab='events']");
    await page.until("document.querySelectorAll('[data-event-list-index]').length >= 2");
    await page.click("[data-event-list-index='1']"); // Click fountain_observed event
    await delay(500);

    // Extract exact frame
    console.log('[Browser Verification] 6. Extracting exact frame @ 600ms...');
    await page.until("document.querySelector('#sync-pill')?.dataset.state === 'synced'");
    await page.eval(`
      (() => {
        const original = window.fetch;
        window.sessionReads = 0;
        window.framePosts = 0;
        window.fetch = (input, options) => {
          if (input === '/api/v1/session') window.sessionReads++;
          if (input === '/api/v1/derivations/frame' && window.framePosts++ === 0) {
            const headers = new Headers(options.headers);
            headers.set('X-CSRF-Token', 'expired-local-session');
            return original(input, {...options, headers});
          }
          return original(input, options);
        };
      })()
    `);
    const exited = once(gobsProc, 'exit', { signal: AbortSignal.timeout(10000) });
    gobsProc.kill('SIGINT');
    await exited;
    await page.until("document.querySelector('#sync-pill')?.dataset.state === 'reconnecting'");
    gobsProc = startServer();
    await waitForUrl(`${baseUrl}/api/v1/session`);
    await page.until("window.sessionReads >= 1 && document.querySelector('#sync-pill')?.dataset.state === 'synced'");
    await page.click('#extract-frame-btn');
    await page.until("!!document.querySelector('#active-image')", 20000);
    await page.until("document.querySelector('#decoded-frame')?.textContent.includes('· PTS ') && window.framePosts === 2");
    console.log('[Browser Verification] Frame extracted with measured timing.');

    // Perform interactive crop
    console.log('[Browser Verification] 7. Generating Crop [200, 150, 400, 300]...');
    await page.type('#crop-x', '200');
    await page.type('#crop-y', '150');
    await page.type('#crop-w', '400');
    await page.type('#crop-h', '300');
    await page.click('#apply-crop-btn');
    await delay(1500);

    // Open Reviews tab and save explicit review
    console.log('[Browser Verification] 8. Recording human review...');
    await page.click(".tab-btn[data-tab='reviews']");
    await page.until("!!document.querySelector('#review-obs')");
    await page.type('#review-author', 'flanor');
    await page.type('#review-obs', 'Central fountain pool ripples and material opacity match reference standard.');
    await page.type('#review-hyp', 'Procedural lighting shaders verified.');
    await page.type('#review-lim', 'Tested with Chrome headless renderer.');
    await page.click('#save-review-btn');
    await delay(1000);

    // Screenshot 2: Desktop Capture Detail
    const ss2 = path.join(screenshotsDir, '02_desktop_capture_detail.png');
    await page.screenshot(ss2);
    console.log(`[Browser Verification] Saved: ${ss2}`);

    // Navigate to Comparison
    console.log('[Browser Verification] 9. Navigating to Comparison View...');
    await page.eval("window.location.hash = '#/compare?before=cap_0001_820703&after=cap_0002_863273&event=fountain_observed'");
    await page.until("!!document.querySelector('#run-compare-btn')");
    await page.click('#run-compare-btn');
    await page.until("!!document.querySelector('#cmp-tab-diff:not(:disabled)')", 25000);
    await page.click('#cmp-tab-diff');
    await page.until("document.querySelector('#cmp-panel-diff:not([hidden]) output')?.textContent.includes('% pixels changed')");
    console.log('[Browser Verification] Comparison artifacts loaded.');

    // Screenshot 3: Desktop Comparison
    const ss3 = path.join(screenshotsDir, '03_desktop_comparison.png');
    await page.screenshot(ss3);
    console.log(`[Browser Verification] Saved: ${ss3}`);

    // Navigate to Activity View
    console.log('[Browser Verification] 10. Navigating to Activity Log...');
    await page.eval("window.location.hash = '#/activity'");
    await page.until("document.querySelectorAll('table.data-table tbody tr').length >= 2");
    await page.click("table.data-table tbody tr:first-child"); // Expand operation details
    await delay(500);

    // Screenshot 4: Desktop Activity
    const ss4 = path.join(screenshotsDir, '04_desktop_activity.png');
    await page.screenshot(ss4);
    console.log(`[Browser Verification] Saved: ${ss4}`);

    // Test Mobile / Narrow Viewport (390x844)
    console.log('[Browser Verification] 11. Testing Mobile Viewport (390x844)...');
    await page.setViewport(390, 844, true);
    await page.eval("history.replaceState(null, '', '/'); window.location.hash = '#/captures/cap_0001_820703'");
    await page.until("!!document.querySelector('.capture-detail-layout')");
    await delay(800);

    // Screenshot 5: Mobile Capture Detail
    const ss5 = path.join(screenshotsDir, '05_mobile_capture_detail.png');
    await page.screenshot(ss5);
    console.log(`[Browser Verification] Saved: ${ss5}`);

    if (createdTempProject) {
      await verifyRecordedRoutes(page, projectDir, gobsCmd);
      await verifyVisualHistory(page, projectDir, gobsCmd, screenshotsDir);
      await verifyOverview(page, projectDir, gobsCmd, screenshotsDir);
    }
    console.log('[Browser Verification] All browser journey checks completed successfully!');
  } finally {
    if (page) {
      try {
        await page.close();
      } catch {}
    }
    if (browserProc) {
      browserProc.kill();
    }
    if (gobsProc) {
      gobsProc.kill('SIGINT');
    }
    if (createdTempProject && fs.existsSync(createdTempProject)) {
      try {
        fs.rmSync(createdTempProject, { recursive: true, force: true });
      } catch {}
    }
    if (tempScreenshots) fs.rmSync(tempScreenshots, { recursive: true, force: true });
    if (profileDir && fs.existsSync(profileDir)) {
      try {
        fs.rmSync(profileDir, { recursive: true, force: true });
      } catch {}
    }
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[Browser Verification Failed]:', err);
    process.exit(1);
  });
}

module.exports = {CDPPage, findChromium, getFreePort, waitForUrl};
