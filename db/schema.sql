CREATE TABLE IF NOT EXISTS items (item_id BIGINT PRIMARY KEY, title TEXT, category_id INT,
                    price NUMERIC(12,2), available BOOLEAN DEFAULT true, updated_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS events (id BIGSERIAL PRIMARY KEY, visitor_id BIGINT NOT NULL, item_id BIGINT NOT NULL,
                     event_type TEXT CHECK (event_type IN ('view','addtocart','transaction')),
                     created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS events_created_idx ON events (created_at);
CREATE TABLE IF NOT EXISTS model_runs (version TEXT PRIMARY KEY, started_at TIMESTAMPTZ DEFAULT now(),
                         params JSONB, metrics JSONB, active BOOLEAN DEFAULT false);
CREATE TABLE IF NOT EXISTS user_recs (visitor_id BIGINT, item_ids BIGINT[], model_version TEXT,
                        created_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY (visitor_id, model_version));
CREATE TABLE IF NOT EXISTS item_similar (item_id BIGINT, similar_ids BIGINT[], model_version TEXT,
                           PRIMARY KEY (item_id, model_version));
CREATE TABLE IF NOT EXISTS popular (category_id INT, item_ids BIGINT[], model_version TEXT,
                      PRIMARY KEY (category_id, model_version));
