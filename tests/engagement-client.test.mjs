import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import test from 'node:test';
import { setAnalyticsChoice } from '../site/audience.js';
import engagementWorker from '../tools/engagement-worker/worker.mjs';
import { GAMES } from '../site/catalogue.js';
import { seoSlug } from '../site/seo.js';

const endpoint = 'https://engagement.example.workers.dev/collect';
let uuidCounter = 0;
let documentCounter = 0;

class BrowserEvents {
  listeners = new Map();

  addEventListener(type, listener) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type).add(listener);
  }

  removeEventListener(type, listener) {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type, properties = {}) {
    for (const listener of this.listeners.get(type) || []) {
      listener({ type, isTrusted: true, target: this, ...properties });
    }
  }

  dispatchEvent(event) { this.dispatch(event.type, { detail: event.detail }); return true; }
}

async function withBrowser(options, run) {
  let elapsed = 0;
  let focused = true;
  const baseTime = options.time ?? 2_000_000_000_000;
  const stored = options.stored ?? new Map();
  const persistent = options.persistent ?? new Map();
  const reports = [];
  const timers = new Map();
  let gamepads = options.gamepads;
  let gamepadReads = 0;
  let onFrameVisibilityChange;
  const sessionStorage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: key => stored.delete(key),
  };
  const localStorage = {
    getItem: key => persistent.get(key) ?? null,
    setItem: (key, value) => persistent.set(key, String(value)),
    removeItem: key => persistent.delete(key),
  };
  const send = (url, body) => {
    assert.equal(url, endpoint);
    const record = JSON.parse(body);
    assert.deepEqual(Object.keys(record).sort(), ['ms', 'page', 'playMs', 'visit', ...(record.acquisition ? ['acquisition'] : []), ...(record.game ? ['game'] : []), ...(record.visitor ? ['visitor'] : [])].sort());
    assert.ok(Number.isInteger(record.ms) && record.ms >= 0);
    assert.ok(Number.isInteger(record.playMs) && record.playMs >= 0 && record.playMs <= record.ms);
    reports.push(record);
  };
  const navigator = {
    globalPrivacyControl: options.gpc ?? false,
    doNotTrack: options.dnt ?? '0',
    sendBeacon(url, body) {
      send(url, body);
      return true;
    },
  };
  if (gamepads) navigator.getGamepads = () => { gamepadReads++; return gamepads; };
  const frame = options.frame ? Object.assign(new BrowserEvents(), {
    hidden: true,
    contentWindow: new BrowserEvents(),
    contentDocument: new BrowserEvents(),
  }) : null;
  const document = Object.assign(new BrowserEvents(), {
    hidden: false,
    visibilityState: 'visible',
    referrer: options.referrer || '',
    hasFocus: () => focused,
    getElementById: id => id === 'frame' ? frame : null,
    querySelector: selector => selector === '#frame' || selector === 'iframe#frame' ? frame : null,
  });
  const window = Object.assign(new BrowserEvents(), { document, navigator, sessionStorage });
  const crypto = {
    randomUUID: () => '00000000-0000-4000-8000-' + String(++uuidCounter).padStart(12, '0'),
  };
  const location = { hostname: 'playpile.net', origin: 'https://playpile.net', search: options.query || '', pathname: options.path ?? (options.frame ? '/play/sky-aces-plane-dogfight-game/' : '/') };
  Object.assign(window, { self: window, top: options.embedded ? {} : window, crypto, location });
  class ClockDate extends Date {
    static now() { return baseTime + elapsed; }
  }
  const globals = {
    window, document, navigator, sessionStorage, localStorage, crypto, location, Date: ClockDate,
    performance: { now: () => elapsed, getEntriesByType: () => [{ type: options.navigationType || 'navigate' }] },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; }
      observe() { onFrameVisibilityChange = this.callback; }
    },
    fetch(url, { body }) {
      send(url, body);
      return Promise.resolve({ ok: true });
    },
    setInterval(callback, delay) {
      const id = timers.size + 1;
      timers.set(id, { callback, delay, next: elapsed + delay });
      return id;
    },
    clearInterval: id => timers.delete(id),
  };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { value, configurable: true });
    if (!(key in window)) window[key] = value;
  }

  const browser = {
    reports,
    persistent,
    choose(allowed) { setAnalyticsChoice(allowed); },
    externalChoice(allowed) {
      persistent.set('pp.analytics.choice', JSON.stringify({ allowed, at: Date.now() }));
      persistent.delete('pp.analytics.visitor');
      window.dispatch('storage', { key: 'pp.analytics.choice' });
    },
    externalVisitor(id) {
      persistent.set('pp.analytics.visitor', JSON.stringify({ id, expires: Date.now() + 86400000 }));
      window.dispatch('storage', { key: 'pp.analytics.visitor' });
    },
    privacySignal() { navigator.globalPrivacyControl = true; },
    jumpClock(milliseconds) {
      elapsed += milliseconds;
      for (const timer of timers.values()) timer.next = elapsed + timer.delay;
    },
    setGamepads(value) { gamepads = value; },
    get gamepadReads() { return gamepadReads; },
    async advance(milliseconds) {
      const end = elapsed + milliseconds;
      for (;;) {
        const timer = [...timers.values()].filter(timer => timer.next <= end)
          .sort((a, b) => a.next - b.next)[0];
        if (!timer) break;
        elapsed = timer.next;
        timer.next += timer.delay;
        timer.callback();
        await settle();
      }
      elapsed = end;
    },
    async active(isTrusted = true) {
      document.dispatch('pointerdown', { isTrusted });
      window.dispatch('pointerdown', { isTrusted });
      await settle();
    },
    async frameInput(isTrusted = true) {
      frame.contentDocument.dispatch('pointerdown', { isTrusted });
      frame.contentWindow.dispatch('pointerdown', { isTrusted });
      await settle();
    },
    async frameReload() {
      onFrameVisibilityChange([{ attributeName: 'src' }]);
      frame.contentDocument = new BrowserEvents();
      frame.dispatch('load');
      await settle();
    },
    async frameVisible(visible) {
      frame.hidden = !visible;
      onFrameVisibilityChange();
      await settle();
    },
    async frameFocus(hasFocus) {
      document.activeElement = hasFocus ? frame : null;
      frame.contentWindow.dispatch(hasFocus ? 'focus' : 'blur');
      await settle();
    },
    async visible(visible) {
      document.hidden = !visible;
      document.visibilityState = visible ? 'visible' : 'hidden';
      focused = visible;
      document.dispatch('visibilitychange');
      await settle();
    },
    async focus(hasFocus) {
      focused = hasFocus;
      window.dispatch(hasFocus ? 'focus' : 'blur');
      await settle();
    },
    async pagehide() {
      window.dispatch('pagehide', { persisted: false });
      await settle();
    },
    async restore() {
      window.dispatch('pageshow', { persisted: true });
      await settle();
    },
  };
  try {
    const { startEngagement } = await import('../site/engagement.js?document=' + ++documentCounter);
    startEngagement(endpoint);
    await settle();
    await run(browser);
    const identities = new Map();
    for (const record of reports) {
      const key = record.visit + '/' + record.page;
      const identity = record.visitor ?? null;
      if (identities.has(key)) assert.equal(identity, identities.get(key), 'identity is immutable for each page record');
      identities.set(key, identity);
    }
  } finally {
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else delete globalThis[key];
    }
  }
}

test('duration is cumulative per page and excludes hidden and unfocused intervals', async () => {
  await withBrowser({}, async browser => {
    await browser.active();
    await browser.advance(12_000);
    await browser.visible(false);
    assert.equal(browser.reports.at(-1)?.ms, 12_000, 'hiding the page flushes time already spent');
    await browser.advance(30_000);
    assert.equal(browser.reports.at(-1)?.ms, 12_000);
    await browser.visible(true);
    await browser.active();
    await browser.advance(7_000);
    await browser.focus(false);
    await browser.advance(30_000);
    await browser.focus(true);
    await browser.active();
    await browser.advance(3_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1)?.ms, 22_000);
    assert.equal(new Set(browser.reports.map(report => report.visit)).size, 1);
    assert.equal(new Set(browser.reports.map(report => report.page)).size, 1);
  });
});

test('idle time is capped and trusted gameplay input restarts the clock', async () => {
  await withBrowser({ frame: true }, async browser => {
    await browser.active();
    await browser.advance(120_000);
    assert.equal(browser.reports.at(-1)?.ms, 90_000, 'the visible idle tab must not count indefinitely');
    await browser.active(false);
    await browser.advance(30_000);
    assert.equal(browser.reports.at(-1)?.ms, 90_000, 'untrusted input cannot resume the timer');
    await browser.frameVisible(true);
    await browser.frameFocus(true);
    await browser.frameInput();
    await browser.advance(12_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1)?.ms, 102_000, 'input in the game frame resumes the same page');
    assert.equal(browser.reports.at(-1)?.playMs, 12_000);
  });
});

test('cabinet play time requires a visible, focused game and ignores activity outside it', async () => {
  await withBrowser({ frame: true }, async browser => {
    await browser.advance(10_000);
    await browser.frameVisible(true);
    await browser.advance(5_000);
    await browser.frameFocus(true);
    await browser.frameInput();
    await browser.advance(60_000);
    await browser.active();
    await browser.advance(40_000);
    assert.equal(browser.reports.at(-1).playMs, 75_000);
    await browser.frameInput();
    await browser.advance(10_000);
    await browser.frameFocus(false);
    await browser.advance(5_000);
    await browser.frameFocus(true);
    await browser.advance(3_000);
    await browser.frameVisible(false);
    await browser.advance(2_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).ms, 135_000);
    assert.equal(browser.reports.at(-1).playMs, 103_000);
  });
});

test('a standalone game starts play time only after trusted input', async () => {
  await withBrowser({ path: '/games/sky-aces/' }, async browser => {
    await browser.advance(10_000);
    await browser.visible(false);
    await browser.advance(5_000);
    await browser.visible(true);
    await browser.active();
    await browser.advance(5_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).ms, 15_000);
    assert.equal(browser.reports.at(-1).playMs, 5_000);
    assert.equal(browser.reports.at(-1).game, 'sky-aces');
  });
});

test('new games report their own catalogue IDs with trusted play and consented identity', async () => {
  const recentGames = ['portside-queue', 'brass-bloom', 'moonlit-tiles', 'parcel-petal', 'tempo-grove', 'mossfire'];
  for (const slug of recentGames) {
    const game = GAMES.find(game => game.slug === slug);
    assert.ok(game, `${slug} must remain a recognized catalogue game`);
    for (const framed of [false, true]) {
      await withBrowser({ path: framed ? `/play/${seoSlug(game)}/` : `/games/${slug}/`, frame: framed }, async browser => {
        browser.choose(true);
        const identity = browser.reports.at(-1);
        assert.ok(identity.visitor);
        if (framed) { await browser.frameVisible(true); await browser.frameFocus(true); }
        await browser.advance(10_000);
        if (framed) await browser.frameInput(false); else await browser.active(false);
        await browser.advance(3_000);
        await browser.pagehide();
        assert.equal(browser.reports.at(-1).playMs, 0, `${slug}: opening/focus or synthetic input is not play`);
        if (framed) await browser.frameInput(); else await browser.active();
        await browser.advance(5_000);
        await browser.focus(false);
        await browser.advance(10_000);
        await browser.pagehide();
        const report = browser.reports.at(-1);
        assert.equal(report.ms, 18_000, `${slug}: dwell remains cumulative and excludes unfocused time`);
        assert.equal(report.playMs, 5_000, `${slug}: trusted game input still starts active play`);
        assert.equal(report.visitor, identity.visitor);
        assert.equal(report.visit, identity.visit);
        assert.equal(report.page, identity.page);
        assert.equal(report.game, slug);
        const writes = [];
        const env = { DB: { prepare: () => ({ bind: (...params) => ({ run: async () => writes.push(params) }) }) } };
        const response = await engagementWorker.fetch(new Request(endpoint, { method: 'POST', headers: {
          Origin: 'https://playpile.net', 'Content-Type': 'text/plain;charset=UTF-8',
        }, body: JSON.stringify(report) }), env);
        assert.equal(response.status, 204);
        assert.deepEqual(writes[0].slice(2), [18_000, 5_000, slug, identity.visitor, 'direct-unknown']);
      });
    }
  }
});

test('existing games retain their per-game attribution and consented browser code', async () => {
  for (const slug of ['sky-aces', 'curveball']) {
    await withBrowser({ path: `/games/${slug}/` }, async browser => {
      browser.choose(true);
      const identity = browser.reports.at(-1);
      await browser.active();
      await browser.advance(5_000);
      await browser.pagehide();
      const report = browser.reports.at(-1);
      assert.equal(report.game, slug);
      assert.equal(report.playMs, 5_000);
      assert.equal(report.ms, 5_000);
      assert.equal(report.visitor, identity.visitor);
      assert.equal(report.visit, identity.visit);
    });
  }
});

test('internal navigation keeps one visit and inactivity starts a new visit', async () => {
  const stored = new Map();
  async function open(time) {
    let report;
    await withBrowser({ stored, time }, async browser => {
      await browser.active();
      await browser.advance(4_000);
      await browser.pagehide();
      report = browser.reports.at(-1);
    });
    return report;
  }
  const start = 2_000_000_000_000;
  const home = await open(start);
  const game = await open(start + 4_000);
  const later = await open(start + 31 * 60_000);
  assert.equal(home.ms, 4_000);
  assert.equal(game.ms, 4_000);
  assert.equal(home.visit, game.visit);
  assert.notEqual(home.page, game.page);
  assert.notEqual(game.visit, later.visit);
});

test('same-tab gameplay inherits the arrival source through navigation and reload', async () => {
  const stored = new Map();
  const time = 2_000_000_000_000;
  const query = '?utm_source=instagram&utm_medium=paid_social&fbclid=a-private-click-id';
  let landing;
  await withBrowser({ stored, time, query }, async browser => { landing = browser.reports[0]; });
  await withBrowser({ stored, time: time + 2_000, path: '/games/sky-aces/', referrer: 'https://playpile.net/?' + query.slice(1) }, async browser => {
    await browser.active();
    await browser.advance(5_000);
    await browser.pagehide();
    const played = browser.reports.at(-1);
    assert.equal(played.visit, landing.visit);
    assert.equal(played.acquisition, 'paid-instagram');
    assert.equal(played.playMs, 5_000);
    assert.ok(!JSON.stringify(browser.reports).includes('a-private-click-id'));
    assert.ok(!JSON.stringify([...stored.values()]).includes('a-private-click-id'));
  });
  await withBrowser({ stored, time: time + 7_000, query, navigationType: 'reload' }, async browser => {
    assert.equal(browser.reports[0].visit, landing.visit);
    assert.equal(browser.reports[0].acquisition, 'paid-instagram');
  });
});

test('a new external click in the same tab acquires its own visit', async () => {
  const stored = new Map();
  const time = 2_000_000_000_000;
  let landing;
  await withBrowser({ stored, time, referrer: 'https://www.google.com/' }, async browser => {
    landing = browser.reports[0];
    assert.equal(landing.acquisition, 'organic-search');
  });
  await withBrowser({ stored, time: time + 2_000, referrer: 'https://instagram.com/' }, async browser => {
    assert.notEqual(browser.reports[0].visit, landing.visit);
    assert.equal(browser.reports[0].acquisition, 'social-unclassified');
  });
});

test('expiry and browser history cannot replay stale campaign attribution', async () => {
  const stored = new Map();
  const time = 2_000_000_000_000;
  const query = '?utm_source=tiktok&utm_medium=organic_social';
  await withBrowser({ stored, time, query }, async browser => {
    const landing = browser.reports[0];
    assert.equal(landing.acquisition, 'organic-tiktok');
    browser.jumpClock(31 * 60_000);
    await browser.restore();
    await browser.active();
    await browser.advance(5_000);
    await browser.pagehide();
    assert.notEqual(browser.reports.at(-1).visit, landing.visit);
    assert.equal(browser.reports.at(-1).acquisition, 'direct-unknown');
  });
  await withBrowser({ stored, time: time + 65 * 60_000, query, navigationType: 'back_forward' }, async browser => {
    assert.equal(browser.reports[0].acquisition, 'direct-unknown');
  });
});

test('activity in an idle tab starts an unknown-source visit without replaying the landing tag', async () => {
  await withBrowser({ query: '?utm_source=facebook&utm_medium=paid_social' }, async browser => {
    const landing = browser.reports[0];
    assert.equal(landing.acquisition, 'paid-facebook');
    browser.jumpClock(31 * 60_000);
    await browser.active();
    await browser.advance(5_000);
    await browser.pagehide();
    assert.notEqual(browser.reports.at(-1).visit, landing.visit);
    assert.equal(browser.reports.at(-1).acquisition, 'direct-unknown');
  });
});

test('the visit source survives allowed and declined repeat analytics without carrying the browser ID forward', async () => {
  await withBrowser({ query: '?utm_source=reddit&utm_medium=organic_social' }, async browser => {
    const landing = browser.reports[0];
    browser.choose(true);
    const identified = browser.reports.at(-1);
    browser.choose(false);
    const anonymous = browser.reports.at(-1);
    assert.equal(landing.acquisition, 'organic-reddit');
    assert.equal(identified.acquisition, 'organic-reddit');
    assert.equal(anonymous.acquisition, 'organic-reddit');
    assert.ok(identified.visitor);
    assert.equal(anonymous.visitor, undefined);
    assert.notEqual(identified.visit, anonymous.visit);
  });
});

test('GPC and Do Not Track suppress duration reports', async () => {
  const query = '?utm_source=instagram&utm_medium=paid_social';
  for (const options of [{ gpc: true, query }, { dnt: '1', query }]) {
    await withBrowser(options, async browser => {
      await browser.active();
      await browser.advance(40_000);
      await browser.pagehide();
      assert.deepEqual(browser.reports, []);
    });
  }
});

test('opening and focusing a game is not a play; untrusted input is ignored', async () => {
  await withBrowser({ frame: true }, async browser => {
    await browser.frameVisible(true);
    await browser.frameFocus(true);
    await browser.advance(30_000);
    await browser.frameInput(false);
    await browser.advance(30_000);
    assert.equal(browser.reports.at(-1).playMs, 0);
    assert.equal(browser.reports.at(-1).game, 'sky-aces');
    await browser.frameInput();
    await browser.advance(4_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).playMs, 4_000);
  });
});

test('repeated focus changes cannot extend the last genuine game input', async () => {
  await withBrowser({ frame: true }, async browser => {
    await browser.frameVisible(true);
    await browser.frameFocus(true);
    await browser.frameInput();
    await browser.advance(30_000);
    await browser.focus(false);
    await browser.advance(120_000);
    await browser.focus(true);
    await browser.advance(30_000);
    await browser.frameFocus(false);
    await browser.frameFocus(true);
    await browser.active();
    await browser.advance(30_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).playMs, 30_000);
    await browser.frameInput();
    await browser.advance(3_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).playMs, 33_000);
  });
});

test('game reload keeps the visit but requires fresh game input', async () => {
  await withBrowser({ frame: true }, async browser => {
    await browser.frameVisible(true);
    await browser.frameFocus(true);
    await browser.frameInput();
    await browser.advance(10_000);
    await browser.frameReload();
    await browser.advance(30_000);
    assert.equal(browser.reports.at(-1).playMs, 10_000);
    await browser.frameInput();
    await browser.advance(5_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).playMs, 15_000);
    assert.equal(new Set(browser.reports.map(record => record.visit)).size, 1);
  });
});

test('a new visit clears the previous game input latch', async () => {
  await withBrowser({ frame: true }, async browser => {
    await browser.frameVisible(true);
    await browser.frameFocus(true);
    await browser.frameInput();
    await browser.advance(10_000);
    await browser.focus(false);
    const previousVisit = browser.reports.at(-1).visit;
    await browser.advance(31 * 60_000);
    await browser.focus(true);
    await browser.advance(30_000);
    assert.notEqual(browser.reports.at(-1).visit, previousVisit);
    assert.equal(browser.reports.at(-1).playMs, 0);
    await browser.frameInput();
    await browser.advance(5_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).playMs, 5_000);
  });
});

test('unknown game paths cannot create attributed play and child frames do not report', async () => {
  await withBrowser({ frame: true, path: '/play/not-a-game/' }, async browser => {
    await browser.frameVisible(true);
    await browser.frameFocus(true);
    await browser.frameInput();
    await browser.advance(5_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).playMs, 0);
    assert.equal(browser.reports.at(-1).game, undefined);
  });
  await withBrowser({ embedded: true, path: '/games/sky-aces/' }, async browser => {
    await browser.active();
    await browser.advance(30_000);
    await browser.pagehide();
    assert.deepEqual(browser.reports, []);
  });
});

test('controller buttons and axes keep active play running beyond 90 seconds', async () => {
  for (const pad of [
    { connected: true, buttons: [{ pressed: true, value: 1 }], axes: [0, 0] },
    { connected: true, buttons: [{ pressed: false, value: 0.5 }], axes: [0, 0] },
    { connected: true, buttons: [], axes: [0, -0.5] },
  ]) {
    await withBrowser({ path: '/games/sky-aces/', gamepads: [null, pad] }, async browser => {
      await browser.advance(120_000);
      await browser.pagehide();
      assert.equal(browser.reports.at(-1).playMs, 119_000, 'play starts at the first one-second controller sample');
      assert.equal(browser.gamepadReads, 120, 'polling is bounded to once per second');
    });
  }
});

test('neutral controllers and small axis drift do not start or indefinitely extend play', async () => {
  const neutral = { connected: true, buttons: [{ pressed: false, value: 0.1 }], axes: [0.1, -0.2] };
  await withBrowser({ path: '/games/sky-aces/', gamepads: [neutral] }, async browser => {
    await browser.advance(120_000);
    assert.equal(browser.reports.at(-1).playMs, 0);
    browser.setGamepads([{ connected: true, buttons: [{ pressed: true, value: 1 }], axes: [] }]);
    await browser.advance(10_000);
    browser.setGamepads([neutral]);
    await browser.advance(120_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).playMs, 99_000, 'idle grace ends 90 seconds after the last controller input');
  });
});

test('controllers are not polled for hidden or unfocused games', async () => {
  const pad = { connected: true, buttons: [{ pressed: true, value: 1 }], axes: [] };
  await withBrowser({ frame: true, gamepads: [pad] }, async browser => {
    await browser.advance(10_000);
    assert.equal(browser.gamepadReads, 0, 'unopened games ignore controllers');
    await browser.frameVisible(true);
    await browser.advance(10_000);
    assert.equal(browser.gamepadReads, 0, 'a visible iframe without focus ignores controllers');
    await browser.frameFocus(true);
    await browser.advance(10_000);
    await browser.visible(false);
    const before = browser.reports.at(-1).playMs;
    const reads = browser.gamepadReads;
    await browser.advance(120_000);
    assert.equal(browser.gamepadReads, reads);
    assert.equal(browser.reports.at(-1).playMs, before);
    await browser.visible(true);
    await browser.focus(false);
    await browser.advance(10_000);
    assert.equal(browser.gamepadReads, reads, 'an unfocused tab does not poll a held button');
  });
});

test('allowing flushes anonymous time before starting a fresh identified page', async () => {
  await withBrowser({ path: '/games/sky-aces/' }, async browser => {
    await browser.active();
    await browser.advance(12_000);
    browser.choose(true);
    const before = browser.reports.at(-2), after = browser.reports.at(-1);
    assert.equal(before.visitor, undefined);
    assert.equal(before.ms, 12_000);
    assert.ok(after.visitor);
    assert.equal(after.ms, 0);
    assert.notEqual(before.page, after.page);
    assert.notEqual(before.visit, after.visit);
    await browser.active();
    await browser.advance(3_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).playMs, 3_000);
  });
});

test('repeat visits share the allowed browser ID but use different visit IDs', async () => {
  const persistent = new Map();
  let first, second;
  await withBrowser({ persistent }, async browser => {
    browser.choose(true);
    await browser.active();
    await browser.advance(5_000);
    await browser.pagehide();
    first = browser.reports.at(-1);
  });
  await withBrowser({ persistent, time: 2_000_086_400_000 }, async browser => {
    await browser.active();
    await browser.advance(7_000);
    await browser.pagehide();
    second = browser.reports.at(-1);
  });
  assert.equal(first.visitor, second.visitor);
  assert.notEqual(first.visit, second.visit);
  assert.notEqual(first.page, second.page);
  assert.equal(second.ms, 7_000);
});

test('local opt-out flushes the old snapshot and never links later time', async () => {
  await withBrowser({}, async browser => {
    browser.choose(true);
    const identified = browser.reports.at(-1);
    await browser.active();
    await browser.advance(8_000);
    browser.choose(false);
    const finalIdentified = browser.reports.at(-2), anonymous = browser.reports.at(-1);
    assert.equal(finalIdentified.visitor, identified.visitor);
    assert.equal(finalIdentified.ms, 8_000);
    assert.equal(anonymous.visitor, undefined);
    assert.notEqual(anonymous.page, finalIdentified.page);
    await browser.advance(5_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).visitor, undefined);
    assert.equal(browser.reports.at(-1).ms, 5_000);
    assert.equal(browser.persistent.has('pp.analytics.visitor'), false);
  });
});

test('cross-tab opt-out discards pending identified time before the next report', async () => {
  await withBrowser({}, async browser => {
    browser.choose(true);
    await browser.active();
    await browser.advance(5_000);
    const previous = browser.reports.at(-1);
    const count = browser.reports.length;
    browser.externalChoice(false);
    assert.equal(browser.reports.length, count, 'no final linked report is sent after another tab revokes consent');
    await browser.active();
    await browser.advance(3_000);
    await browser.pagehide();
    const next = browser.reports.at(-1);
    assert.equal(next.visitor, undefined);
    assert.equal(next.ms, 3_000);
    assert.notEqual(next.page, previous.page);
  });
});

test('cross-tab allowance and ID replacement start fresh records without retroactive attribution', async () => {
  await withBrowser({}, async browser => {
    await browser.active();
    await browser.advance(5_000);
    browser.externalChoice(true);
    await browser.active();
    await browser.advance(3_000);
    await browser.pagehide();
    const first = browser.reports.at(-1);
    assert.ok(first.visitor);
    assert.equal(first.ms, 3_000);
    const replacement = '11111111-1111-4111-8111-111111111111';
    browser.externalVisitor(replacement);
    await browser.active();
    await browser.advance(4_000);
    await browser.pagehide();
    const next = browser.reports.at(-1);
    assert.equal(next.visitor, replacement);
    assert.equal(next.ms, 4_000);
    assert.notEqual(next.page, first.page);
    assert.notEqual(next.visit, first.visit);
  });
});

test('expiry in an open tab stops linking and a later Allow cannot inherit old time', async () => {
  await withBrowser({}, async browser => {
    browser.choose(true);
    const original = browser.reports.at(-1);
    await browser.active();
    await browser.advance(5_000);
    browser.jumpClock(90 * 86400000);
    await browser.active();
    await browser.advance(3_000);
    await browser.pagehide();
    const expired = browser.reports.at(-1);
    assert.equal(expired.visitor, undefined);
    assert.equal(expired.ms, 3_000);
    assert.notEqual(expired.page, original.page);
    browser.choose(true);
    await browser.active();
    await browser.advance(2_000);
    await browser.pagehide();
    const renewed = browser.reports.at(-1);
    assert.notEqual(renewed.visitor, original.visitor);
    assert.equal(renewed.ms, 2_000);
  });
});

test('same Allow keeps the visit and privacy signals stop all collection', async () => {
  await withBrowser({}, async browser => {
    browser.choose(true);
    const first = browser.reports.at(-1);
    browser.choose(true);
    await browser.active();
    await browser.advance(5_000);
    await browser.pagehide();
    assert.equal(browser.reports.at(-1).page, first.page);
    assert.equal(browser.reports.at(-1).visitor, first.visitor);
    browser.privacySignal();
    const count = browser.reports.length;
    await browser.active();
    await browser.advance(40_000);
    await browser.pagehide();
    assert.equal(browser.reports.length, count);
    assert.equal(browser.persistent.has('pp.analytics.visitor'), false);
  });
});
