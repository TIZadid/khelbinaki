-- Everything on Telegram (2026-11-26). Posting and "I'm in" need a Telegram account;
-- the bot introduces host and player once the host accepts. Old posts keep their
-- phone/contact_mode/edit_token columns; new posts leave them unused.

-- So the bot can hand someone a t.me link, and knows which of our bots they use.
ALTER TABLE accounts ADD COLUMN username TEXT;
ALTER TABLE accounts ADD COLUMN bot TEXT NOT NULL DEFAULT 'gk';

-- "I'm in": one per player per post. Only the host sees them.
CREATE TABLE requests (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  tg_id TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (post_id, tg_id)
);
CREATE INDEX idx_requests_tg ON requests (tg_id);
