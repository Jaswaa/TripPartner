CREATE TABLE IF NOT EXISTS trip_travellers (
  id TEXT PRIMARY KEY NOT NULL,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  pickup_location TEXT NOT NULL DEFAULT '',
  pickup_time TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS trip_travellers_trip_idx
  ON trip_travellers(trip_id, user_id, sort_order);

CREATE TABLE IF NOT EXISTS trip_expenses (
  id TEXT PRIMARY KEY NOT NULL,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  split_type TEXT NOT NULL CHECK (split_type IN ('equal', 'selected', 'custom')),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'ai_estimate_import')),
  source_key TEXT,
  idempotency_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS trip_expenses_trip_idx
  ON trip_expenses(trip_id, user_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS trip_expenses_source_key_idx
  ON trip_expenses(trip_id, source_key)
  WHERE source_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS trip_expenses_idempotency_idx
  ON trip_expenses(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS trip_expense_shares (
  expense_id TEXT NOT NULL REFERENCES trip_expenses(id) ON DELETE CASCADE,
  traveller_id TEXT NOT NULL REFERENCES trip_travellers(id) ON DELETE CASCADE,
  share_paise INTEGER NOT NULL CHECK (share_paise >= 0),
  PRIMARY KEY (expense_id, traveller_id)
);

CREATE INDEX IF NOT EXISTS trip_expense_shares_traveller_idx
  ON trip_expense_shares(traveller_id);

CREATE TABLE IF NOT EXISTS trip_payments (
  id TEXT PRIMARY KEY NOT NULL,
  trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  traveller_id TEXT NOT NULL REFERENCES trip_travellers(id) ON DELETE CASCADE,
  category TEXT,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  payment_date TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS trip_payments_trip_idx
  ON trip_payments(trip_id, user_id, payment_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS trip_payments_traveller_idx
  ON trip_payments(traveller_id);

CREATE UNIQUE INDEX IF NOT EXISTS trip_payments_idempotency_idx
  ON trip_payments(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
