-- Phase 1 initial schema: Lorcana Card Catalog, PT-BR Localization & Effect Templates
CREATE TABLE IF NOT EXISTS card_catalog (
  id TEXT PRIMARY KEY NOT NULL,
  set_code TEXT NOT NULL,
  set_name TEXT NOT NULL,
  collector_number TEXT NOT NULL,
  name_en TEXT NOT NULL,
  version_en TEXT,
  card_type TEXT NOT NULL,
  ink_colors TEXT NOT NULL,
  lore_value INTEGER,
  cost INTEGER,
  text_en TEXT NOT NULL DEFAULT '',
  image_small_url TEXT,
  layout TEXT NOT NULL DEFAULT 'normal'
);

CREATE INDEX IF NOT EXISTS idx_card_catalog_name_en ON card_catalog (name_en);
CREATE INDEX IF NOT EXISTS idx_card_catalog_set_num ON card_catalog (set_code, collector_number);
CREATE INDEX IF NOT EXISTS idx_card_catalog_type ON card_catalog (card_type);

CREATE TABLE IF NOT EXISTS card_localization (
  card_id TEXT NOT NULL,
  locale TEXT NOT NULL,
  name_localized TEXT NOT NULL,
  version_localized TEXT,
  search_aliases TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY (card_id, locale),
  FOREIGN KEY (card_id) REFERENCES card_catalog (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_card_localization_name ON card_localization (name_localized);

CREATE TABLE IF NOT EXISTS card_effect_template (
  id TEXT PRIMARY KEY NOT NULL,
  card_id TEXT NOT NULL,
  trigger_phase TEXT NOT NULL,
  duration_type TEXT NOT NULL,
  target_scope TEXT NOT NULL,
  lore_delta INTEGER NOT NULL DEFAULT 0,
  effect_kind TEXT NOT NULL,
  summary_pt TEXT NOT NULL,
  summary_en TEXT NOT NULL,
  FOREIGN KEY (card_id) REFERENCES card_catalog (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_card_effect_template_card_id ON card_effect_template (card_id);
