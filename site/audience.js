// Optional first-party repeat-visit measurement. Never reads saves or profiles.
import { drivingPrivacyMenu, mountDrivingPrivacy } from './driving-privacy.js';

let removeDrivingPrivacy;
const CHOICE = 'pp.analytics.choice';
const VISITOR = 'pp.analytics.visitor';
const LIFETIME = 90 * 24 * 60 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const privacyBlocked = () => Boolean(navigator.globalPrivacyControl || navigator.doNotTrack === '1');
export const isAudienceStorageKey = key => key === null || key === CHOICE || key === VISITOR;

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function removeVisitor() {
  try { localStorage.removeItem(VISITOR); } catch {}
}
export function analyticsChoice() {
  if (privacyBlocked()) { removeVisitor(); return false; }
  const saved = read(CHOICE);
  const age = Date.now() - saved?.at;
  if (typeof saved?.allowed === 'boolean' && age >= 0 && age < LIFETIME) return saved.allowed;
  removeVisitor();
  return null;
}

function savedVisitor() {
  const saved = read(VISITOR);
  const remaining = saved?.expires - Date.now();
  return UUID.test(saved?.id || '') && remaining > 0 && remaining <= LIFETIME ? saved : null;
}

export function visitorCode() {
  if (analyticsChoice() !== true || !globalThis.crypto?.randomUUID) { removeVisitor(); return null; }
  const existing = savedVisitor();
  if (existing) return existing.id;
  const consent = read(CHOICE);
  const expires = Math.min(Date.now() + LIFETIME, consent.at + LIFETIME);
  const saved = { id: crypto.randomUUID(), expires };
  try { localStorage.setItem(VISITOR, JSON.stringify(saved)); } catch { return null; }
  return saved.id;
}

export function setAnalyticsChoice(allowed) {
  const next = allowed === true && !privacyBlocked();
  const current = analyticsChoice();
  // Repeating Allow must not split a browser's history or renew its expiry.
  if (next === current && (!next || savedVisitor())) return;
  window.dispatchEvent(new Event('pp-analytics-choice-changing'));
  removeVisitor();
  try { localStorage.setItem(CHOICE, JSON.stringify({ allowed: next, at: Date.now() })); } catch {}
  window.dispatchEvent(new Event('pp-analytics-choice-changed'));
}

export function showAnalyticsChoice() {
  if (removeDrivingPrivacy && !document.getElementById('pp-analytics-choice')) {
    removeDrivingPrivacy();
    removeDrivingPrivacy = null;
  }
  if (!document.body || document.getElementById('pp-analytics-choice')) return;
  const settings = ['/settings/', '/settings', '/site/settings.html'].includes(location.pathname);
  const choice = analyticsChoice();
  if (privacyBlocked() || (choice !== null && !settings)) return;
  const panel = document.createElement('section');
  panel.id = 'pp-analytics-choice';
  panel.setAttribute('aria-label', 'Repeat-visit analytics choice');
  const slot = document.querySelector('[data-playpile-notices]');
  const main = document.querySelector('main');
  const portal = document.body.classList.contains('arcade-site') && main;
  const drivingMenu = !slot && window.self === window.top && drivingPrivacyMenu(location.pathname);
  const anchor = !slot && !settings && portal && portal.querySelector('.stagebar, .browse-heading, .world-hero');
  const compact = anchor && !anchor.matches('.stagebar');
  const layout = drivingMenu ? 'position:relative;margin:0;' : settings || slot || portal ? 'position:relative;margin:16px auto;' : 'position:fixed;bottom:12px;left:12px;right:12px;margin:auto;z-index:10000;';
  panel.style.cssText = layout + 'box-sizing:border-box;max-width:640px;background:#152b2c;color:#fff;border:2px solid #dfbe75;border-radius:12px;padding:14px;box-shadow:0 8px 32px #0005;font:16px/1.4 system-ui';
  panel.innerHTML = '<strong data-i18n="analyticsPrompt">Help improve PlayPile?</strong><p data-i18n="analyticsDescription" style="margin:8px 0">Allow a random browser code to measure whether browsers return and link visit sources and time spent across visits? No names or game saves. The code expires after 90 days. Games work either way.</p><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button type="button" data-choice="no" data-i18n="analyticsDecline">No thanks</button><button type="button" data-choice="yes" data-i18n="analyticsAllow">Allow</button><a href="/site/privacy.html#analytics" data-i18n="analyticsDetails" style="color:#f5d99b">Privacy details</a></div><small data-i18n="analyticsSettings" style="display:block;margin-top:8px;font-size:14px">Change your choice in Settings &amp; info.</small>';
  if (compact) {
    // Players can reach the game list immediately. Both choices and the full
    // disclosure are available in a single, keyboard-accessible control.
    panel.style.cssText += ';margin:8px auto;padding:0 12px;box-shadow:none;';
    const disclosure = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Optional privacy choices';
    summary.dataset.i18n = 'optionalPrivacy';
    summary.style.cssText = 'display:list-item;box-sizing:border-box;min-height:44px;padding:10px 0;cursor:pointer;';
    panel.querySelector('small').style.paddingBottom = '12px';
    disclosure.append(summary, ...panel.childNodes);
    panel.append(disclosure);
  }
  const updateStatus = () => {
    const selected = analyticsChoice();
    const title = panel.querySelector('strong');
    title.dataset.i18n = selected === true ? 'analyticsOn' : selected === false ? 'analyticsOff' : 'analyticsPrompt';
    title.textContent = selected === true ? 'Repeat-visit analytics is on' : selected === false ? 'Repeat-visit analytics is off' : 'Help improve PlayPile?';
    const decline = panel.querySelector('[data-choice="no"]');
    decline.dataset.i18n = settings ? 'analyticsTurnOff' : 'analyticsDecline';
    decline.textContent = settings ? 'Turn off' : 'No thanks';
  };
  for (const button of panel.querySelectorAll('button')) {
    button.style.cssText = 'min-height:44px;padding:8px 16px;border:1px solid #dfbe75;border-radius:6px;background:#fff;color:#152b2c;font:inherit;cursor:pointer';
    button.addEventListener('click', () => {
      setAnalyticsChoice(button.dataset.choice === 'yes');
      if (settings) updateStatus();
      else if (removeDrivingPrivacy) {
        removeDrivingPrivacy();
        removeDrivingPrivacy = null;
      }
      else panel.remove();
    });
  }
  if (settings) updateStatus();
  if (drivingMenu) {
    removeDrivingPrivacy = mountDrivingPrivacy(panel, drivingMenu);
    return;
  }
  // Keep the optional choice in the page flow, away from the full-screen game
  // and touch controls. The browse/category headings keep it easy to find.
  if (anchor) {
    anchor.after(panel);
    return;
  }
  const host = slot || (settings && main) || portal || document.body;
  host.appendChild(panel);
}
