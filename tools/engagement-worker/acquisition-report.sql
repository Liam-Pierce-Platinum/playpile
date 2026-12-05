-- Private aggregate reports. In D1 Console run one query at a time, replacing
-- the ? parameters with quoted UTC timestamps, e.g. '2026-12-05 08:00:00'.
-- ?1 = inclusive cohort start; ?2 = exclusive cohort end.
-- ?3 (retention only) = exclusive observation cutoff.

-- Visit conversion by the source for each visit in the selected interval.
-- An opted-in browser can appear in more than one source. Do not sum its counts.
SELECT COALESCE(acquisition, 'unmeasured') AS source,
       COUNT(*) AS measured_visits,
       COUNT(play_ms) AS play_measured_visits,
       COUNT(*) FILTER (WHERE play_ms > 0) AS playing_visits,
       ROUND(100.0 * COUNT(*) FILTER (WHERE play_ms > 0)
             / NULLIF(COUNT(play_ms), 0), 2) AS play_visit_percent,
       COUNT(*) FILTER (WHERE play_ms > 0 AND fully_identified) AS identifiable_playing_visits,
       COUNT(DISTINCT CASE WHEN play_ms > 0 AND fully_identified THEN visitor_id END)
         AS distinct_playing_browsers,
       ROUND(SUM(play_ms) / 60000.0, 2) AS active_play_minutes
FROM engagement_acquisition_visits
WHERE first_recorded_at >= ?1 AND first_recorded_at < ?2
GROUP BY COALESCE(acquisition, 'unmeasured')
ORDER BY measured_visits DESC, source;

-- Calendar-day active players in the opted-in sample, deduplicated across
-- sources and visits. The day is UTC and follows each visit's first beacon.
SELECT DATE(first_recorded_at) AS visit_day_utc,
       COUNT(*) FILTER (WHERE play_ms > 0) AS playing_visits,
       COUNT(*) FILTER (WHERE play_ms > 0 AND fully_identified) AS identifiable_playing_visits,
       COUNT(DISTINCT CASE WHEN play_ms > 0 AND fully_identified THEN visitor_id END)
         AS distinct_playing_browsers
FROM engagement_acquisition_visits
WHERE first_recorded_at >= ?1 AND first_recorded_at < ?2
GROUP BY DATE(first_recorded_at)
ORDER BY visit_day_utc;

-- Exact calendar-day D7/D30 returning play by each consenting browser's first
-- recorded playing visit source. Include only full days observed for each rate.
WITH ranked_plays AS (
  SELECT visitor_id, acquisition, first_recorded_at,
         DATE(first_recorded_at) AS play_day,
         ROW_NUMBER() OVER (
           PARTITION BY visitor_id ORDER BY first_recorded_at, visit_id
         ) AS play_number
  FROM engagement_acquisition_visits
  WHERE fully_identified AND play_ms > 0 AND first_recorded_at < ?3
), play_days AS (
  SELECT DISTINCT visitor_id, play_day FROM ranked_plays
), cohorts AS (
  SELECT COALESCE(first_play.acquisition, 'unmeasured') AS first_play_source,
         DATETIME(first_play.play_day, '+8 days') <= ?3 AS mature_d7,
         DATETIME(first_play.play_day, '+31 days') <= ?3 AS mature_d30,
         day7.visitor_id IS NOT NULL AS played_d7,
         day30.visitor_id IS NOT NULL AS played_d30
  FROM ranked_plays AS first_play
  LEFT JOIN play_days AS day7 ON day7.visitor_id = first_play.visitor_id
    AND day7.play_day = DATE(first_play.play_day, '+7 days')
  LEFT JOIN play_days AS day30 ON day30.visitor_id = first_play.visitor_id
    AND day30.play_day = DATE(first_play.play_day, '+30 days')
  WHERE first_play.play_number = 1
    AND first_play.first_recorded_at >= ?1 AND first_play.first_recorded_at < ?2
)
SELECT first_play_source,
       COUNT(*) AS first_play_browsers,
       SUM(mature_d7) AS eligible_d7,
       SUM(mature_d7 AND played_d7) AS returning_d7,
       ROUND(100.0 * SUM(mature_d7 AND played_d7) / NULLIF(SUM(mature_d7), 0), 2)
         AS retention_d7_percent,
       SUM(mature_d30) AS eligible_d30,
       SUM(mature_d30 AND played_d30) AS returning_d30,
       ROUND(100.0 * SUM(mature_d30 AND played_d30) / NULLIF(SUM(mature_d30), 0), 2)
         AS retention_d30_percent
FROM cohorts
GROUP BY first_play_source
ORDER BY first_play_browsers DESC, first_play_source;
