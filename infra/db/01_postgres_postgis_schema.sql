-- ============================================================================
-- GuardianNet PostgreSQL + PostGIS Schema (Metadata & Geofences)
-- SLA: Geofence Breach Notification < 1.5 seconds
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS postgis;

-- Circles Table (Family / Group)
CREATE TABLE IF NOT EXISTS circles (
    circle_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL,
    encryption_key_hash VARCHAR(64), -- E2EE Verification Hash
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Users Table
CREATE TABLE IF NOT EXISTS users (
    user_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    circle_id UUID REFERENCES circles(circle_id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    phone_number VARCHAR(20) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('PARENT', 'CHILD', 'TEEN', 'PET_TRACKER')),
    device_id UUID UNIQUE NOT NULL,
    fcm_token TEXT,
    apns_voip_token TEXT,
    status VARCHAR(30) DEFAULT 'ONLINE',
    last_diagnostic_alert TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_circle_id ON users(circle_id);
CREATE INDEX IF NOT EXISTS idx_users_device_id ON users(device_id);

-- Geofences Table (Polygons & H3 Res-10 Cells)
CREATE TABLE IF NOT EXISTS geofences (
    geofence_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    circle_id UUID REFERENCES circles(circle_id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    type VARCHAR(20) DEFAULT 'SAFE' CHECK (type IN ('SAFE', 'DANGER', 'CUSTOM')),
    boundary GEOMETRY(Polygon, 4326) NOT NULL,
    h3_cells BIGINT[] NOT NULL, -- Array of H3 Resolution-10 Hexagons covering polygon
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_geofences_circle ON geofences(circle_id);
CREATE INDEX IF NOT EXISTS idx_geofences_spatial ON geofences USING GIST(boundary);
CREATE INDEX IF NOT EXISTS idx_geofences_h3 ON geofences USING GIN(h3_cells);

-- Evasion & Tamper Audit Log Table
CREATE TABLE IF NOT EXISTS tamper_audit_logs (
    log_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    device_id UUID NOT NULL REFERENCES users(device_id) ON DELETE CASCADE,
    circle_id UUID NOT NULL REFERENCES circles(circle_id) ON DELETE CASCADE,
    event_type VARCHAR(40) NOT NULL,
    recorded_at TIMESTAMP WITH TIME ZONE NOT NULL,
    last_battery_pct SMALLINT,
    last_location GEOMETRY(Point, 4326),
    raw_payload BYTEA,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tamper_device_time ON tamper_audit_logs(device_id, recorded_at DESC);

-- Emergency SOS Events Table
CREATE TABLE IF NOT EXISTS emergency_events (
    event_id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    device_id UUID NOT NULL,
    circle_id UUID NOT NULL,
    emergency_type VARCHAR(40) NOT NULL,
    status VARCHAR(20) DEFAULT 'TRIGGERED' CHECK (status IN ('TRIGGERED', 'COUNTDOWN', 'DISPATCHED', 'RESOLVED', 'CANCELLED')),
    location GEOMETRY(Point, 4326),
    battery_pct SMALLINT,
    speed_mps REAL,
    audio_stream_session_id VARCHAR(100),
    crash_features JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    resolved_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_emergency_circle_status ON emergency_events(circle_id, status);
