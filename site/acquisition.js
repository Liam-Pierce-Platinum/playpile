// Only these labels leave the browser. Never report referrer URLs, raw campaign
// text, or click IDs. Keep the Worker's accepted values in sync with this set.
export const ACQUISITION_CHANNELS = new Set([
  'paid-instagram', 'paid-facebook', 'paid-meta', 'paid-tiktok', 'paid-search', 'paid-other',
  'hook-a', 'hook-b', 'organic-instagram', 'organic-facebook', 'organic-tiktok', 'organic-reddit',
  'organic-youtube', 'organic-search', 'organic-social', 'social-unclassified', 'referral',
  'shared-challenge', 'direct-unknown',
]);

const SOCIAL_SOURCES = new Map([
  ['instagram', 'instagram'], ['ig', 'instagram'], ['facebook', 'facebook'], ['fb', 'facebook'],
  ['tiktok', 'tiktok'], ['reddit', 'reddit'], ['youtube', 'youtube'],
]);
const META_SOURCES = new Set(['meta', 'messenger', 'msg', 'audience_network', 'an']);
const SEARCH_SOURCES = new Set(['google', 'bing', 'duckduckgo', 'yahoo', 'yandex', 'baidu']);
const PAID_MEDIA = new Set(['paid_social', 'paidsocial', 'paid_search', 'paidsearch', 'paid', 'cpc', 'ppc', 'cpm', 'display']);
const SOCIAL_HOSTS = [
  'instagram.com', 'facebook.com', 'fb.com', 'fb.me', 'threads.net', 'threads.com', 'tiktok.com',
  'reddit.com', 'redd.it', 'youtube.com', 'youtu.be', 'twitter.com', 'x.com', 't.co', 'linkedin.com',
  'pinterest.com', 'snapchat.com', 'discord.com', 'discord.gg', 'messenger.com', 'whatsapp.com',
  'com.instagram.android', 'com.facebook.katana',
];
const SEARCH_HOSTS = ['bing.com', 'duckduckgo.com', 'search.yahoo.com', 'yandex.com', 'yandex.ru', 'baidu.com', 'com.google.android.googlequicksearchbox'];
const GOOGLE_SEARCH_HOSTS = new Set([
  'google.com', 'google.co.uk', 'google.co.in', 'google.co.id', 'google.com.ar', 'google.com.mx',
  'google.com.pk', 'google.com.ph', 'google.com.br', 'google.ca', 'google.com.au', 'google.de', 'google.fr',
]);

function taggedChannel(params) {
  const tag = name => (params.get('utm_' + name) || '').trim().toLowerCase();
  const source = tag('source');
  const medium = tag('medium').replaceAll('-', '_');
  const social = SOCIAL_SOURCES.get(source);

  if ((social === 'instagram' || social === 'facebook' || META_SOURCES.has(source)) && medium === 'paid_social' && tag('campaign') === 'es_arcade_hook_ab_20261128') {
    const content = tag('content');
    if (content === 'hook_a_discovery') return 'hook-a';
    if (content === 'hook_b_challenge') return 'hook-b';
  }
  if (PAID_MEDIA.has(medium)) {
    if (social === 'instagram' || social === 'facebook' || social === 'tiktok') return `paid-${social}`;
    if (META_SOURCES.has(source)) return 'paid-meta';
    if (medium === 'paid_search' || medium === 'paidsearch' || ((medium === 'cpc' || medium === 'ppc') && SEARCH_SOURCES.has(source))) return 'paid-search';
    return 'paid-other';
  }
  if (medium === 'organic_social' || (medium === 'organic' && !SEARCH_SOURCES.has(source))) return social ? `organic-${social}` : 'organic-social';
  if (medium === 'organic_search' || medium === 'organic') return 'organic-search';
  if (medium === 'social') return 'social-unclassified';
  if (medium === 'referral') return 'referral';
  if (source === 'playpile' && (medium === 'challenge_share' || medium === 'shared_challenge')) return 'shared-challenge';
  return null;
}

export function acquisitionForEntry(query, referrer, origin) {
  let host = '';
  let protocol = '';
  try {
    const referringPage = new URL(referrer);
    host = referringPage.hostname.toLowerCase();
    protocol = referringPage.protocol;
  } catch {}
  let siteHost = '';
  try { siteHost = new URL(origin).hostname.toLowerCase(); } catch {}
  if (host && siteHost && host.replace(/^www\./, '') === siteHost.replace(/^www\./, '')) return { channel: 'direct-unknown', external: false };

  const params = new URLSearchParams(query);
  const tag = taggedChannel(params);
  if (tag) return { channel: tag, external: true };
  if (!host) return { channel: 'direct-unknown', external: false };
  const matches = domains => domains.some(domain => host === domain || host.endsWith('.' + domain));
  if (matches(SOCIAL_HOSTS)) return { channel: 'social-unclassified', external: true };
  const googleSearch = (protocol === 'https:' && GOOGLE_SEARCH_HOSTS.has(host.replace(/^www\./, '')))
    || (protocol === 'android-app:' && host === 'com.google.android.googlequicksearchbox');
  if (googleSearch && ['gclid', 'gbraid', 'wbraid'].some(key => params.has(key))) return { channel: 'paid-search', external: true };
  if (matches(SEARCH_HOSTS) || /(^|\.)google\.(?:com|[a-z]{2}|(?:co|com)\.[a-z]{2})$/.test(host)) return { channel: 'organic-search', external: true };
  return { channel: 'referral', external: true };
}
