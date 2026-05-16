-- Day Genie PostgreSQL Schema
-- Run: psql -U postgres -d day_genie -f schema.sql

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  preferences JSONB DEFAULT '{"theme":"light","notifications":true}',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Route searches / history
CREATE TABLE IF NOT EXISTS route_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  source VARCHAR(255) NOT NULL,
  destination VARCHAR(255) NOT NULL,
  source_coords JSONB,          -- {lat, lng}
  destination_coords JSONB,     -- {lat, lng}
  desired_arrival_time TIMESTAMP,
  recommended_departure_time TIMESTAMP,
  distance_km DECIMAL(10,2),
  estimated_duration_min INTEGER,
  predicted_delay_min INTEGER,
  weather_condition VARCHAR(100),
  traffic_level VARCHAR(50),    -- low | moderate | high
  route_data JSONB,             -- full route polyline + steps
  alternate_routes JSONB,
  fuel_savings_liters DECIMAL(6,2),
  time_savings_min INTEGER,
  created_at TIMESTAMP DEFAULT NOW()
);

-- ML prediction logs
CREATE TABLE IF NOT EXISTS prediction_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  route_history_id UUID REFERENCES route_history(id) ON DELETE SET NULL,
  model_version VARCHAR(50),
  input_features JSONB,
  predicted_delay_min DECIMAL(6,2),
  actual_delay_min DECIMAL(6,2),  -- filled later for model evaluation
  confidence_score DECIMAL(4,3),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Traffic alerts
CREATE TABLE IF NOT EXISTS traffic_alerts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  route_id UUID REFERENCES route_history(id) ON DELETE CASCADE,
  alert_type VARCHAR(50),       -- heavy_traffic | weather | delay
  message TEXT,
  sent_at TIMESTAMP DEFAULT NOW(),
  is_read BOOLEAN DEFAULT FALSE
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_route_history_user ON route_history(user_id);
CREATE INDEX IF NOT EXISTS idx_route_history_created ON route_history(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prediction_logs_route ON prediction_logs(route_history_id);
CREATE INDEX IF NOT EXISTS idx_alerts_user ON traffic_alerts(user_id);
