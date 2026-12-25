ALTER TABLE trips ADD COLUMN idempotency_key TEXT;
ALTER TABLE trips ADD COLUMN updated_at TEXT;

UPDATE trips SET updated_at = created_at WHERE updated_at IS NULL;

CREATE UNIQUE INDEX trips_user_idempotency_key_idx
ON trips(user_id, idempotency_key)
WHERE idempotency_key IS NOT NULL;

CREATE TABLE trip_generation_requests (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, idempotency_key)
);

CREATE INDEX trip_generation_requests_trip_idx
ON trip_generation_requests(user_id, trip_id);
