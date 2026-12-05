import assert from 'node:assert/strict';
import test from 'node:test';
import { acquisitionForEntry } from '../site/acquisition.js';

const origin = 'https://playpile.net';
const classify = (query, referrer = '') => acquisitionForEntry(query, referrer, origin);

test('published hook test codes distinguish A and B, without sending other campaign values', () => {
  const prefix = '?lang=es&utm_source=instagram&utm_medium=paid_social&utm_campaign=es_arcade_hook_ab_20261128';
  assert.deepEqual(classify(prefix + '&utm_content=hook_a_discovery&fbclid=test'), { channel: 'hook-a', external: true });
  assert.deepEqual(classify(prefix + '&utm_content=hook_b_challenge'), { channel: 'hook-b', external: true });
  assert.equal(classify(prefix + '&utm_content=anything@example.com').channel, 'paid-instagram');
  assert.equal(classify('?utm_source=facebook&utm_medium=organic_social&utm_content=hook_a_discovery').channel, 'organic-facebook');
});

test('campaign tags classify deliberate distribution, independent of the external referrer', () => {
  assert.equal(classify('?utm_source=IG&utm_medium=paid-social', 'https://t.co/link').channel, 'paid-instagram');
  assert.equal(classify('?utm_source=fb&utm_medium=paid_social').channel, 'paid-facebook');
  assert.equal(classify('?utm_source=an&utm_medium=paid_social').channel, 'paid-meta');
  assert.equal(classify('?utm_source=tiktok&utm_medium=paid_social').channel, 'paid-tiktok');
  assert.equal(classify('?utm_source=google&utm_medium=cpc').channel, 'paid-search');
  assert.equal(classify('?utm_source=anything&utm_medium=paid_social').channel, 'paid-other');
  for (const source of ['tiktok', 'instagram', 'facebook', 'reddit', 'youtube']) {
    assert.equal(classify(`?utm_source=${source}&utm_medium=organic_social`).channel, `organic-${source}`);
  }
  assert.equal(classify('?utm_source=linkedin&utm_medium=organic_social').channel, 'organic-social');
  assert.equal(classify('?utm_source=playpile&utm_medium=challenge_share').channel, 'shared-challenge');
});

test('untagged social, internal links and unknown attribution stay separate from paid', () => {
  assert.deepEqual(classify('?fbclid=anything', 'https://l.facebook.com/l.php'), { channel: 'social-unclassified', external: true });
  assert.equal(classify('', 'https://tiktok.com/@playpileofficial').channel, 'social-unclassified');
  assert.deepEqual(classify('?fbclid=anything'), { channel: 'direct-unknown', external: false });
  assert.deepEqual(classify('?utm_source=facebook&utm_medium=paid_social', 'https://www.playpile.net/browse/'), { channel: 'direct-unknown', external: false });
  assert.equal(classify('', 'https://www.google.co.uk/').channel, 'organic-search');
  assert.equal(classify('', 'android-app://com.google.android.googlequicksearchbox/').channel, 'organic-search');
  assert.equal(classify('', 'https://www.google.co.uk.example.net/path').channel, 'referral');
  assert.equal(classify('', 'https://notinstagram.com/path').channel, 'referral');
});

test('Google ad ID presence requires a recognized Google referrer and yields to campaign tags', () => {
  for (const key of ['gclid', 'gbraid', 'wbraid']) {
    const query = `?${key}=private-id`;
    assert.deepEqual(classify(query, 'https://www.google.com/search'), { channel: 'paid-search', external: true });
    assert.equal(classify(query, 'https://www.google.co.in/search').channel, 'paid-search');
    assert.equal(classify(query, 'android-app://com.google.android.googlequicksearchbox/').channel, 'paid-search');
    assert.equal(classify(query, 'https://www.google.com.example.net/').channel, 'referral');
    assert.equal(classify(query, 'https://l.facebook.com/l.php').channel, 'social-unclassified');
    assert.equal(classify(query).channel, 'direct-unknown');
    assert.equal(classify(query + '&utm_source=tiktok&utm_medium=organic_social', 'https://www.google.com/search').channel, 'organic-tiktok');
  }
});
