CREATE TABLE ai_usage (
  -- UTC date, YYYY-MM-DD.
  day TEXT NOT NULL,
  -- user:<id>, or ip:<hash> for a guest.
  subject TEXT NOT NULL,
  calls INTEGER NOT NULL,
  PRIMARY KEY (day, subject)
);
