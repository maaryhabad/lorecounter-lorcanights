-- Phase 4 schema: Saved Player Decks & Multi-Round Group Sessions
CREATE TABLE IF NOT EXISTS player_decks (
  id TEXT PRIMARY KEY NOT NULL,
  group_player_id TEXT NOT NULL,
  name TEXT NOT NULL,
  inks TEXT NOT NULL DEFAULT '[]',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (group_player_id) REFERENCES group_players (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_player_decks_player_id ON player_decks (group_player_id);

CREATE TABLE IF NOT EXISTS group_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  group_id TEXT NOT NULL,
  name TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  FOREIGN KEY (group_id) REFERENCES groups (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_group_sessions_group_started ON group_sessions (group_id, started_at DESC);

ALTER TABLE matches ADD COLUMN session_id TEXT;
ALTER TABLE matches ADD COLUMN session_round_number INTEGER;

ALTER TABLE match_participants ADD COLUMN deck_id TEXT;
ALTER TABLE match_participants ADD COLUMN deck_name TEXT;
