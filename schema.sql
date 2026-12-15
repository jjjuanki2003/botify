-- Esquema SQL equivalente para PostgreSQL / Supabase (Sección 3.4)
-- El prototipo usa SQLite nativo (node:sqlite) por defecto para ejecución local sin fricción,
-- manteniendo este esquema 100% compatible para despliegue en Supabase PostgreSQL.

CREATE TABLE IF NOT EXISTS clients (
  id SERIAL PRIMARY KEY,
  phone VARCHAR(32) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  funnel_state VARCHAR(32) NOT NULL DEFAULT 'NUEVO'
    CHECK (funnel_state IN ('NUEVO', 'COTIZANDO', 'ESPERANDO_PAGO', 'COMPRADO', 'ENCUESTADO')),
  interested_product TEXT,
  requires_human_support BOOLEAN NOT NULL DEFAULT FALSE,
  opt_out BOOLEAN NOT NULL DEFAULT FALSE,
  followup_count INTEGER NOT NULL DEFAULT 0,
  last_interaction_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  direction VARCHAR(16) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  message_type VARCHAR(32) NOT NULL DEFAULT 'text',
  body TEXT NOT NULL,
  media_mime_type VARCHAR(64),
  media_filename VARCHAR(255),
  ai_analysis JSONB,
  meta_message_id VARCHAR(128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scheduled_tasks (
  id SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  funnel_step VARCHAR(64) NOT NULL,
  scheduled_for TIMESTAMPTZ NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'executed', 'cancelled')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  executed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS csat_responses (
  id SERIAL PRIMARY KEY,
  client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  sentiment_score DOUBLE PRECISION,
  perceived_friction TEXT,
  summary TEXT,
  raw_feedback TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sandbox_whitelist (
  id SERIAL PRIMARY KEY,
  phone VARCHAR(32) UNIQUE NOT NULL,
  label VARCHAR(80) NOT NULL,
  verified_otp BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
