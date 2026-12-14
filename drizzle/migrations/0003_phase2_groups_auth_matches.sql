-- Phase 2 schema: Optional Google-only Auth, Recurring Groups, Group Players, Matches & Participants
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  google_sub TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY NOT NULL,
  invite_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  edit_pin_hash TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_groups_invite_code ON groups (invite_code);

CREATE TABLE IF NOT EXISTS group_memberships (
  user_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, group_id),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  FOREIGN KEY (group_id) REFERENCES groups (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS group_players (
  id TEXT PRIMARY KEY NOT NULL,
  group_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  default_inks TEXT NOT NULL DEFAULT '[]',
  avatar_color TEXT NOT NULL DEFAULT '#d99b26',
  created_at TEXT NOT NULL,
  FOREIGN KEY (group_id) REFERENCES groups (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_group_players_group_id ON group_players (group_id);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY NOT NULL,
  group_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  target_lore INTEGER NOT NULL DEFAULT 20,
  total_rounds INTEGER NOT NULL DEFAULT 1,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  winner_participant_id TEXT,
  effects_summary TEXT NOT NULL DEFAULT '[]',
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  FOREIGN KEY (group_id) REFERENCES groups (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_matches_group_finished ON matches (group_id, finished_at DESC);

CREATE TABLE IF NOT EXISTS match_participants (
  id TEXT PRIMARY KEY NOT NULL,
  match_id TEXT NOT NULL,
  group_player_id TEXT,
  player_name TEXT NOT NULL,
  inks TEXT NOT NULL DEFAULT '[]',
  final_lore INTEGER NOT NULL DEFAULT 0,
  seat_order INTEGER NOT NULL DEFAULT 0,
  is_winner INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (match_id) REFERENCES matches (id) ON DELETE CASCADE,
  FOREIGN KEY (group_player_id) REFERENCES group_players (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_match_participants_match_id ON match_participants (match_id);
