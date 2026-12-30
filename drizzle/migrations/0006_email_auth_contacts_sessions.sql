-- Phase 5 schema: Email OTP Auth, Contacts, Deck Nicknames & Session-level Seating
CREATE TABLE IF NOT EXISTS email_otps (
  id TEXT PRIMARY KEY NOT NULL,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_email_otps_email_created ON email_otps (email, created_at DESC);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  token_hash TEXT UNIQUE NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_sessions_token_hash ON auth_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions (user_id);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY NOT NULL,
  owner_user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  email TEXT,
  default_inks TEXT NOT NULL DEFAULT '[]',
  avatar_color TEXT NOT NULL DEFAULT '#d99b26',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (owner_user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_contacts_owner ON contacts (owner_user_id, display_name ASC);

CREATE TABLE IF NOT EXISTS contact_decks (
  id TEXT PRIMARY KEY NOT NULL,
  contact_id TEXT NOT NULL,
  name TEXT NOT NULL,
  nickname TEXT,
  inks TEXT NOT NULL DEFAULT '[]',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (contact_id) REFERENCES contacts (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_contact_decks_contact_id ON contact_decks (contact_id);

ALTER TABLE player_decks ADD COLUMN nickname TEXT;
ALTER TABLE group_players ADD COLUMN contact_id TEXT;
ALTER TABLE group_players ADD COLUMN email TEXT;
ALTER TABLE match_participants ADD COLUMN deck_nickname TEXT;
