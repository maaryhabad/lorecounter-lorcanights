import { z } from "zod";

export const gameTypeSchema = z.enum(["lorcana", "magic"]);

export const magicFormatSchema = z.enum([
  "standard",
  "commander",
  "brawl",
  "two_headed_giant",
  "custom",
]);

export const inkColorSchema = z.enum(["amber", "amethyst", "emerald", "ruby", "sapphire", "steel"]);

export const manaColorSchema = z.enum(["white", "blue", "black", "red", "green", "colorless"]);

export const matchModeSchema = z.enum(["single_device", "multi_device"]);

export const seatRotationSchema = z.union([
  z.literal(0),
  z.literal(90),
  z.literal(180),
  z.literal(270),
]);

export const triggerPhaseSchema = z.enum(["START_OF_TURN", "END_OF_TURN", "ON_EVENT", "PASSIVE"]);

export const durationTypeSchema = z.enum([
  "THIS_TURN",
  "UNTIL_NEXT_TURN",
  "FULL_ROUND",
  "PERSISTENT",
  "EVENT_REMINDER",
]);

export const targetScopeSchema = z.enum([
  "OWNER",
  "SPECIFIC_PLAYER",
  "ALL_OPPONENTS",
  "ALL_PLAYERS",
]);

export const effectKindSchema = z.enum([
  "LORE_GAIN",
  "LORE_LOSS",
  "LORE_MODIFIER",
  "RESTRICTION",
  "REMINDER",
]);

export const cardTypeSchema = z.enum(["Character", "Action", "Item", "Location"]);

export const turnDirectionSchema = z.enum(["clockwise", "counterclockwise"]);

export const tableShapeSchema = z.enum(["rectangular", "round"]);

export const playerConfigSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  name: z.string().trim().min(1).max(32),
  inks: z.array(inkColorSchema).max(2),
  manaColors: z.array(manaColorSchema).max(6).optional(),
  rotation: seatRotationSchema.optional(),
  groupPlayerId: z.string().min(1).max(80).nullable().optional(),
  deckId: z.string().min(1).max(80).nullable().optional(),
  deckName: z.string().trim().max(60).nullable().optional(),
  deckNickname: z.string().trim().max(60).nullable().optional(),
});

export const matchConfigSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  gameType: gameTypeSchema.optional().default("lorcana"),
  magicFormat: magicFormatSchema.nullable().optional(),
  startingLife: z.number().int().min(1).max(200).optional(),
  commanderDamageEnabled: z.boolean().optional(),
  mode: matchModeSchema.optional().default("single_device"),
  players: z.array(playerConfigSchema).min(2).max(5),
  targetLore: z.number().int().min(1).max(200).optional().default(20),
  startingPlayerIndex: z.number().int().min(0).max(4).optional(),
  turnDirection: turnDirectionSchema.optional().default("clockwise"),
  tableShape: tableShapeSchema.optional().default("rectangular"),
  sessionId: z.string().min(1).max(80).nullable().optional(),
  sessionRoundNumber: z.number().int().min(1).max(200).nullable().optional(),
  timerDurationSeconds: z.number().int().min(0).max(14400).optional().default(3000),
  timerWarningSeconds: z.number().int().min(0).max(3600).optional().default(300),
  extraTurnsEnabled: z.boolean().optional().default(true),
  extraTurnsMax: z.number().int().min(1).max(10).optional().default(5),
  startedAt: z.string().optional(),
});

export const attachEffectInputSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  cardId: z.string().min(1).max(80).nullable().optional(),
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(400).optional().default(""),
  sourcePlayerId: z.string().min(1).max(64),
  targetScope: targetScopeSchema,
  targetPlayerId: z.string().min(1).max(64).nullable().optional(),
  triggerPhase: triggerPhaseSchema,
  durationType: durationTypeSchema,
  effectKind: effectKindSchema,
  loreDelta: z.number().int().min(-20).max(20),
});

export const cardEffectTemplateSchema = z.object({
  id: z.string().min(1),
  cardId: z.string().min(1),
  triggerPhase: triggerPhaseSchema,
  durationType: durationTypeSchema,
  targetScope: targetScopeSchema,
  loreDelta: z.number().int().min(-20).max(20),
  effectKind: effectKindSchema,
  summaryPt: z.string().min(1),
  summaryEn: z.string().min(1),
});

export const catalogCardSchema = z.object({
  id: z.string().min(1),
  setCode: z.string().min(1),
  setName: z.string().min(1),
  collectorNumber: z.string().min(1),
  nameEn: z.string().min(1),
  versionEn: z.string().nullable(),
  cardType: cardTypeSchema,
  inkColors: z.array(inkColorSchema).min(1).max(2),
  loreValue: z.number().int().min(0).nullable(),
  cost: z.number().int().min(0).nullable(),
  textEn: z.string(),
  imageSmallUrl: z.string().url().nullable(),
  layout: z.string().min(1),
  namePt: z.string().nullable(),
  versionPt: z.string().nullable(),
  aliasesPt: z.array(z.string()),
  effectTemplates: z.array(cardEffectTemplateSchema),
});

export const lorcastCardSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().nullable().optional(),
  layout: z.string().optional().default("normal"),
  cost: z.number().int().nullable().optional(),
  ink: z.string().nullable().optional(),
  inks: z.array(z.string()).nullable().optional(),
  type: z.array(z.string()).min(1),
  text: z.string().nullable().optional(),
  lore: z.number().int().nullable().optional(),
  collector_number: z.string().min(1),
  image_uris: z
    .object({
      digital: z
        .object({
          small: z.string().url().optional(),
          normal: z.string().url().optional(),
        })
        .optional(),
    })
    .nullable()
    .optional(),
  set: z.object({
    id: z.string().min(1),
    code: z.string().min(1),
    name: z.string().min(1),
  }),
});

export const lorcastSetSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  name: z.string().min(1),
  released_at: z.string().nullable().optional(),
});

export const catalogSearchQuerySchema = z.object({
  q: z.string().max(120).optional().default(""),
  type: cardTypeSchema.optional(),
  ink: inkColorSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(40),
});
