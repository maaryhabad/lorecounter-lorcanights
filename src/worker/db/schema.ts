import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const cardCatalog = sqliteTable("card_catalog", {
  id: text("id").primaryKey(),
  setCode: text("set_code").notNull(),
  setName: text("set_name").notNull(),
  collectorNumber: text("collector_number").notNull(),
  nameEn: text("name_en").notNull(),
  versionEn: text("version_en"),
  cardType: text("card_type").notNull(),
  inkColors: text("ink_colors").notNull(), // JSON string array of InkColor
  loreValue: integer("lore_value"),
  cost: integer("cost"),
  textEn: text("text_en").notNull().default(""),
  imageSmallUrl: text("image_small_url"),
  layout: text("layout").notNull().default("normal"),
});

export const cardLocalization = sqliteTable(
  "card_localization",
  {
    cardId: text("card_id")
      .notNull()
      .references(() => cardCatalog.id, { onDelete: "cascade" }),
    locale: text("locale").notNull(),
    nameLocalized: text("name_localized").notNull(),
    versionLocalized: text("version_localized"),
    searchAliases: text("search_aliases").notNull().default("[]"), // JSON string array
  },
  (table) => [primaryKey({ columns: [table.cardId, table.locale] })],
);

export const cardEffectTemplate = sqliteTable("card_effect_template", {
  id: text("id").primaryKey(),
  cardId: text("card_id")
    .notNull()
    .references(() => cardCatalog.id, { onDelete: "cascade" }),
  triggerPhase: text("trigger_phase").notNull(),
  durationType: text("duration_type").notNull(),
  targetScope: text("target_scope").notNull(),
  loreDelta: integer("lore_delta").notNull().default(0),
  effectKind: text("effect_kind").notNull(),
  summaryPt: text("summary_pt").notNull(),
  summaryEn: text("summary_en").notNull(),
});
