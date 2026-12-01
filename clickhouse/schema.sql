CREATE DATABASE IF NOT EXISTS ara54;

CREATE TABLE IF NOT EXISTS ara54.rum_events
(
  event_id String,
  project_id LowCardinality(String),
  occurred_at DateTime('UTC'),
  page_path String,
  event_type LowCardinality(String),
  country LowCardinality(String),
  region LowCardinality(String),
  device LowCardinality(String),
  browser LowCardinality(String),
  connection LowCardinality(String),
  lcp_ms UInt32,
  cls Float32,
  inp_ms UInt32,
  load_ms UInt32,
  session_id String,
  engaged_ms UInt32,
  viewport LowCardinality(String),
  referrer_host String
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(occurred_at)
ORDER BY (project_id, occurred_at, country, page_path)
TTL occurred_at + INTERVAL 180 DAY;
