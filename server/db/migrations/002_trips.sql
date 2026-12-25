CREATE TABLE trips (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  departure_location TEXT NOT NULL,
  destination TEXT NOT NULL,
  travellers INTEGER NOT NULL,
  days INTEGER NOT NULL,
  budget REAL NOT NULL,
  budget_type TEXT NOT NULL CHECK (budget_type IN ('total', 'person')),
  itinerary_json TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX trips_user_created_idx ON trips(user_id, created_at DESC);
