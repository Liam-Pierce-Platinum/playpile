import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES, MESSAGES } from '../site/arcade-locales.js';
import { localizedGameQuery, translate } from '../site/arcade-locale.js';
import { search } from '../site/arcade-shell.js';

test('campaign languages have the site navigation, controls and fallback copy', () => {
  assert.deepEqual(LANGUAGES.map(([code]) => code), ['en', 'ms', 'km', 'id', 'lo', 'my', 'fil', 'th', 'pt', 'vi', 'hi', 'ur', 'ar', 'es']);
  for (const [code] of LANGUAGES) {
    for (const key of ['browse', 'categories', 'profile', 'settings', 'searchGames', 'returnTitle', 'play', 'englishContent']) {
      assert.ok(MESSAGES[code][key], code + ': ' + key);
    }
    if (code !== 'en') assert.notEqual(MESSAGES[code].englishContent, MESSAGES.en.englishContent, code);
  }
  assert.equal(translate('browse', {}, 'unsupported'), 'Browse Games');
  assert.equal(translate('resultCount', { count: 1, query: 'PS1' }, 'es'), '1 resultado para «PS1»');
});

test('translated search labels find catalogue games without changing game names', () => {
  assert.equal(localizedGameQuery('Carreras 3D', 'es'), 'driving 3d');
  assert.equal(localizedGameQuery('เกมแข่งรถ', 'th'), 'driving');
  assert.equal(localizedGameQuery('فن البكسل', 'ar'), 'pixel art');
  assert.equal(localizedGameQuery("Luke's Diner", 'es'), "Luke's Diner");
  assert.ok(search(localizedGameQuery('Carreras 3D', 'es')).length > 0);
  assert.deepEqual(search(localizedGameQuery('فن البكسل', 'ar')), search('pixel art'));
});

test('supported ad landing languages are saved and unsupported values keep the preference', async (t) => {
  const location = { search: '?utm_source=meta&lang=es' };
  const preferences = new Map([['pd.ui.language', 'id']]);
  for (const [name, value] of Object.entries({
    location,
    localStorage: {
      getItem: key => preferences.get(key),
      setItem: (key, value) => preferences.set(key, value),
    },
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }

  const landing = await import('../site/arcade-locale.js?campaign-landing');
  assert.equal(landing.getLocale(), 'es');
  assert.equal(preferences.get('pd.ui.language'), 'es');

  location.search = '';
  const nextPage = await import('../site/arcade-locale.js?campaign-next-page');
  assert.equal(nextPage.getLocale(), 'es');

  location.search = '?lang=unsupported';
  const invalid = await import('../site/arcade-locale.js?campaign-invalid');
  assert.equal(invalid.getLocale(), 'es');
  assert.equal(preferences.get('pd.ui.language'), 'es');
});

test('new visitors use a supported browser language without saving an inferred choice', async (t) => {
  const location = { search: '' };
  const navigator = { languages: ['fr-CA', 'es-AR'], language: 'fr-CA' };
  const preferences = new Map();
  for (const [name, value] of Object.entries({
    location, navigator,
    localStorage: {
      getItem: key => preferences.get(key),
      setItem: (key, value) => preferences.set(key, value),
    },
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }

  const first = await import('../site/arcade-locale.js?browser-first');
  assert.equal(first.getLocale(), 'es');
  assert.equal(preferences.size, 0);

  preferences.set('pd.ui.language', 'en');
  const saved = await import('../site/arcade-locale.js?browser-saved');
  assert.equal(saved.getLocale(), 'en');

  preferences.clear();
  navigator.languages = ['tl-PH', 'en-US'];
  const filipino = await import('../site/arcade-locale.js?browser-filipino');
  assert.equal(filipino.getLocale(), 'fil');

  navigator.languages = ['fr-CA'];
  const fallback = await import('../site/arcade-locale.js?browser-fallback');
  assert.equal(fallback.getLocale(), 'en');
  assert.equal(preferences.size, 0);
});
