CREATE TABLE cover_letters (
  -- Made by the browser, so it is only unique within one user.
  id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- The cover letter JSON. NULL marks a deleted one, so the delete can reach other devices.
  data TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
