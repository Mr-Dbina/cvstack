CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  -- 1 to 5, only for rating_submitted.
  rating INTEGER,
  -- NULL for a guest.
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE INDEX events_name ON events (name, created_at);
CREATE INDEX events_user ON events (user_id);
