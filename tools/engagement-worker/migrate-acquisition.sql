-- Apply once after migrate-returning-visitors.sql. Check table_info first.
-- Legacy pages and any older client beacons retain a NULL acquisition code.
ALTER TABLE engagement_pages ADD COLUMN acquisition TEXT;

-- Keep this view identical to the one in schema.sql.
CREATE VIEW IF NOT EXISTS engagement_acquisition_visits AS
WITH ranked_pages AS (
  SELECT visit_id, created_at, active_ms, play_ms, visitor_id, acquisition,
         ROW_NUMBER() OVER (PARTITION BY visit_id ORDER BY created_at, page_id) AS page_number
  FROM engagement_pages
)
SELECT visit_id, MIN(created_at) AS first_recorded_at,
       SUM(active_ms) AS active_ms, SUM(play_ms) AS play_ms,
       MAX(CASE WHEN page_number = 1 THEN acquisition END) AS acquisition,
       MAX(CASE WHEN page_number = 1 THEN visitor_id END) AS visitor_id,
       COUNT(DISTINCT visitor_id) = 1 AND COUNT(visitor_id) = COUNT(*) AS fully_identified
FROM ranked_pages GROUP BY visit_id;
