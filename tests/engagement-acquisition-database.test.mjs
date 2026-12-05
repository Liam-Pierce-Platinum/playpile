import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const read = name => readFileSync(new URL('../tools/engagement-worker/' + name, import.meta.url), 'utf8');
const queries = read('acquisition-report.sql').replace(/^--.*$/gm, '').split(';')
  .map(query => query.trim()).filter(Boolean);
const readRows = (db, query, ...args) => db.prepare(query).all(...args).map(row => ({ ...row }));
const start = '2026-12-05 00:00:00';
const end = '2026-12-11 00:00:00';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(read('schema.sql'));
  const insert = db.prepare(`
    INSERT INTO engagement_pages (visit_id, page_id, active_ms, play_ms, created_at, visitor_id, acquisition)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const page = (visit, id, at, visitor, acquisition, play = 6000) => {
    insert.run(visit, id, 12000, play, at, visitor, acquisition);
  };
  return { db, page };
}

test('migration preserves existing data, D1 views and older client beacons', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const legacySchema = read('schema.sql').split('-- One visit uses one landing source.')[0]
      .replace('  acquisition TEXT,\n', '');
    db.exec(legacySchema);
    db.exec(`
      INSERT INTO engagement_pages
        (visit_id, page_id, active_ms, created_at, play_ms, game_id, visitor_id, last_seen_at)
      VALUES ('legacy-visit', 'legacy-page', 9000, '2026-12-05 00:01:00', 6000,
              'apex', 'legacy-browser', '2026-12-05 00:01:07')
    `);
    db.exec(read('migrate-acquisition.sql'));
    db.exec(`
      INSERT INTO engagement_pages (visit_id, page_id, active_ms, play_ms, created_at)
      VALUES ('old-client', 'new-page', 1000, 0, '2026-12-05 06:12:00')
    `);
    assert.deepEqual(readRows(db, 'SELECT acquisition FROM engagement_pages'), [
      { acquisition: null }, { acquisition: null },
    ]);
    assert.equal(db.prepare('SELECT play_ms FROM engagement_visit_totals WHERE play_ms > 0').get().play_ms, 6000);
    assert.equal(db.prepare('SELECT sessions FROM engagement_visitor_summary').get().sessions, 1);
    assert.equal(db.prepare('SELECT plays FROM engagement_game_summary').get().plays, 1);
    assert.deepEqual(readRows(db, queries[0], start, end), [{
      source: 'unmeasured', measured_visits: 2, play_measured_visits: 2,
      playing_visits: 1, play_visit_percent: 50, identifiable_playing_visits: 1,
      distinct_playing_browsers: 1, active_play_minutes: 0.1,
    }]);
  } finally { db.close(); }
});

test('acquisition combines pages into one visit and uses the first stored source', () => {
  const { db, page } = fixture();
  try {
    page('first', 'lobby', '2026-12-05 01:01:00', 'player', 'paid-instagram', 0);
    page('first', 'game', '2026-12-05 01:02:00', 'player', 'direct-unknown', 6000);
    page('another-tab', 'game', '2026-12-05 02:00:00', 'player', 'organic-search', 9000);
    page('visit-no-game', 'lobby', '2026-12-05 03:00:00', 'reader', 'paid-instagram', 0);
    page('old-visit', 'lobby', '2026-12-06 00:00:00', null, null, null);
    page('old-visit', 'game', '2026-12-06 00:03:00', null, 'referral', 1000);
    page('no-play-data', 'lobby', '2026-12-06 05:00:00', null, 'referral', null);
    page('anonymous', 'game', '2026-12-06 07:00:00', null, 'organic-search', 6000);
    page('excluded', 'game', end, 'player', 'organic-search', 8000);

    const sources = Object.fromEntries(readRows(db, queries[0], start, end).map(row => [row.source, row]));
    assert.equal(sources['paid-instagram'].measured_visits, 2);
    assert.equal(sources['paid-instagram'].playing_visits, 1);
    assert.equal(sources['paid-instagram'].play_visit_percent, 50);
    assert.equal(sources['paid-instagram'].active_play_minutes, 0.1);
    assert.equal(sources['organic-search'].playing_visits, 2);
    assert.equal(sources['organic-search'].identifiable_playing_visits, 1);
    assert.equal(sources.unmeasured.playing_visits, 1, 'later page did not backfill a historical visit');
    assert.equal(sources.referral.play_visit_percent, null, 'no play measurement is missing, not zero');
    assert.equal(sources['direct-unknown'], undefined);
    assert.deepEqual(readRows(db, queries[1], start, end), [
      { visit_day_utc: '2026-12-05', playing_visits: 2, identifiable_playing_visits: 2, distinct_playing_browsers: 1 },
      { visit_day_utc: '2026-12-06', playing_visits: 2, identifiable_playing_visits: 0, distinct_playing_browsers: 0 },
    ]);
  } finally { db.close(); }
});

test('D7 and D30 compare first-play cohorts to full observed return days with actual play', () => {
  const { db, page } = fixture();
  try {
    page('alpha-first', 'game', '2026-12-05 01:00:00', 'alpha', 'paid-instagram');
    page('alpha-repeat-same-day', 'game', '2026-12-05 09:00:00', 'alpha', 'organic-search');
    page('alpha-day-7', 'game', '2026-12-12 10:00:00', 'alpha', 'direct-unknown');
    page('alpha-day-30', 'game', '2027-01-04 12:00:00', 'alpha', 'organic-reddit');
    page('beta-first', 'game', '2026-12-05 02:00:00', 'beta', 'paid-instagram');
    page('beta-day-7', 'lobby', '2026-12-12 14:00:00', 'beta', 'direct-unknown', 0);
    page('beta-day-8', 'game', '2026-12-13 09:00:00', 'beta', 'direct-unknown');
    page('gamma-first', 'game', '2026-12-10 03:00:00', 'gamma', 'organic-search');
    page('gamma-day-7', 'game', '2026-12-17 10:00:00', 'gamma', 'organic-search');
    page('delta-before-cohort', 'game', '2026-12-04 06:00:00', 'delta', null);
    page('delta-in-cohort', 'game', '2026-12-05 06:00:00', 'delta', 'paid-instagram');
    page('anonymous-first', 'game', '2026-12-05 07:00:00', null, 'paid-instagram');
    page('mixed-identity', 'lobby', '2026-12-05 08:00:00', null, 'paid-instagram', 0);
    page('mixed-identity', 'game', '2026-12-05 08:05:00', 'conflicting', 'paid-instagram');

    const midDay = readRows(db, queries[2], start, end, '2026-12-12 12:00:00');
    assert.equal(midDay[0].eligible_d7, 0);
    assert.equal(midDay[0].retention_d7_percent, null);
    const fullDay = readRows(db, queries[2], start, end, '2026-12-13 00:00:00');
    assert.deepEqual(fullDay, [
      { first_play_source: 'paid-instagram', first_play_browsers: 2,
        eligible_d7: 2, returning_d7: 1, retention_d7_percent: 50,
        eligible_d30: 0, returning_d30: 0, retention_d30_percent: null },
      { first_play_source: 'organic-search', first_play_browsers: 1,
        eligible_d7: 0, returning_d7: 0, retention_d7_percent: null,
        eligible_d30: 0, returning_d30: 0, retention_d30_percent: null },
    ]);
    const month = readRows(db, queries[2], start, end, '2027-01-05 00:00:00');
    assert.equal(month[0].eligible_d30, 2);
    assert.equal(month[0].retention_d30_percent, 50);
    assert.equal(month[1].retention_d7_percent, 100);
    assert.equal(month[1].eligible_d30, 0);
  } finally { db.close(); }
});
