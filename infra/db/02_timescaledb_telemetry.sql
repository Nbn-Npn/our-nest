-- ============================================================================
-- GuardianNet TimescaleDB Schema (Location Telemetry Time-Series)
-- Target: 100,000 pings/sec ingestion throughput, P99 latency < 800ms
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS location_telemetry (
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL,
    device_id UUID NOT NULL,
    circle_id UUID NOT NULL,
    location GEOMETRY(Point, 4326) NOT NULL,
    h3_res10 BIGINT NOT NULL,
    speed_mps REAL,
    heading_deg REAL,
    altitude_m REAL,
    accuracy_m REAL,
    battery_pct SMALLINT,
    motion_state VARCHAR(20)
);

-- Partition into 1-day chunks
SELECT create_hypertable('location_telemetry', 'recorded_at', chunk_time_interval => INTERVAL '1 day', if_not_exists => TRUE);

-- High-performance indexes
CREATE INDEX IF NOT EXISTS idx_telemetry_device_time ON location_telemetry (device_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_circle_time ON location_telemetry (circle_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_h3 ON location_telemetry (h3_res10, recorded_at DESC);

-- Enable automatic chunk compression after 7 days
ALTER TABLE location_telemetry SET (
    timescaledb.compress,
    timescaledb.compress_segmentby = 'device_id, circle_id',
    timescaledb.compress_orderby = 'recorded_at DESC'
);

SELECT add_compression_policy('location_telemetry', INTERVAL '7 days', if_not_exists => TRUE);

-- Retain raw telemetry for 90 days
SELECT add_retention_policy('location_telemetry', INTERVAL '90 days', if_not_exists => TRUE);
