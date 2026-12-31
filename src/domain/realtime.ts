import { z } from "zod";
import { attachEffectInputSchema, inkColorSchema, matchConfigSchema } from "./schemas.ts";

export const triggerDecisionSchema = z.object({
  effectId: z.string().min(1),
  action: z.enum(["apply", "skip", "banish"]),
});

export const roomActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("ADJUST_LORE"),
    playerId: z.string().min(1),
    delta: z.number().int().min(-100).max(100),
    reason: z.string().max(120).optional(),
  }),
  z.object({
    type: z.literal("ADJUST_POISON"),
    playerId: z.string().min(1),
    delta: z.number().int().min(-20).max(20),
  }),
  z.object({
    type: z.literal("ADJUST_COMMANDER_DAMAGE"),
    targetPlayerId: z.string().min(1),
    sourcePlayerId: z.string().min(1),
    delta: z.number().int().min(-50).max(50),
    alsoAdjustLife: z.boolean().optional().default(true),
  }),
  z.object({
    type: z.literal("TOGGLE_MONARCH"),
    playerId: z.string().min(1),
  }),
  z.object({
    type: z.literal("ATTACH_EFFECT"),
    effect: attachEffectInputSchema,
  }),
  z.object({
    type: z.literal("REMOVE_EFFECT"),
    effectId: z.string().min(1),
  }),
  z.object({
    type: z.literal("TRIGGER_REMINDER"),
    effectId: z.string().min(1),
  }),
  z.object({
    type: z.literal("PASS_TURN"),
  }),
  z.object({
    type: z.literal("RESOLVE_TRIGGERS"),
    decisions: z.array(triggerDecisionSchema),
  }),
  z.object({
    type: z.literal("CANCEL_TRIGGERS"),
  }),
  z.object({
    type: z.literal("UNDO"),
  }),
  z.object({
    type: z.literal("REDO"),
  }),
  z.object({
    type: z.literal("CONTINUE_AFTER_VICTORY"),
  }),
  z.object({
    type: z.literal("FINISH_MATCH"),
  }),
  z.object({
    type: z.literal("TIMER_START"),
  }),
  z.object({
    type: z.literal("TIMER_PAUSE"),
  }),
  z.object({
    type: z.literal("TIMER_RESET"),
    durationSeconds: z.number().int().min(0).max(14400).optional(),
  }),
  z.object({
    type: z.literal("TIMER_TICK"),
    elapsedSeconds: z.number().int().min(1).max(60).optional().default(1),
  }),
  z.object({
    type: z.literal("SWAP_SEATS"),
    indexA: z.number().int().min(0).max(4),
    indexB: z.number().int().min(0).max(4),
  }),
  z.object({
    type: z.literal("SHUFFLE_SEATS"),
  }),
  z.object({
    type: z.literal("SET_TURN_DIRECTION"),
    direction: z.enum(["clockwise", "counterclockwise"]),
  }),
  z.object({
    type: z.literal("SET_TABLE_SHAPE"),
    shape: z.enum(["rectangular", "round"]),
  }),
  z.object({
    type: z.literal("SET_STARTING_PLAYER"),
    startingPlayerIndex: z.number().int().min(0).max(4),
  }),
  z.object({
    type: z.literal("START_NEXT_MATCH"),
    config: matchConfigSchema,
  }),
  z.object({
    type: z.literal("PING"),
  }),
]);

export type RoomClientAction = z.input<typeof roomActionSchema>;

export const createRoomRequestSchema = z.object({
  config: matchConfigSchema,
  groupId: z.string().min(1).max(64).nullable().optional(),
});

export const nextSessionMatchRequestSchema = z.object({
  config: matchConfigSchema,
});

export const requestOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(160),
});

export const verifyOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(160),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Code must be 6 digits"),
  displayName: z.string().trim().min(1).max(48).optional(),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(48),
});

export const createContactSchema = z.object({
  displayName: z.string().trim().min(1).max(32),
  email: z.string().trim().toLowerCase().email().max(160).nullable().optional(),
  defaultInks: z.array(inkColorSchema).max(2).optional().default([]),
  avatarColor: z.string().trim().max(24).optional().default("#d99b26"),
});

export const updateContactSchema = z.object({
  displayName: z.string().trim().min(1).max(32).optional(),
  email: z.string().trim().toLowerCase().email().max(160).nullable().optional(),
  defaultInks: z.array(inkColorSchema).max(2).optional(),
  avatarColor: z.string().trim().max(24).optional(),
});

export const createContactDeckSchema = z.object({
  name: z.string().trim().min(1).max(60),
  nickname: z.string().trim().max(60).nullable().optional(),
  inks: z.array(inkColorSchema).min(1).max(2),
  isDefault: z.boolean().optional().default(false),
});

export const updateContactDeckSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  nickname: z.string().trim().max(60).nullable().optional(),
  inks: z.array(inkColorSchema).min(1).max(2).optional(),
  isDefault: z.boolean().optional(),
});

export const createGroupRequestSchema = z.object({
  name: z.string().trim().min(2).max(60),
  editPin: z.string().trim().min(4).max(12).optional(),
  players: z
    .array(
      z.object({
        displayName: z.string().trim().min(1).max(32),
        defaultInks: z.array(inkColorSchema).max(2).optional().default([]),
        avatarColor: z.string().trim().max(24).optional().default("#d99b26"),
        contactId: z.string().min(1).max(80).nullable().optional(),
        email: z.string().trim().toLowerCase().email().max(160).nullable().optional(),
      }),
    )
    .max(30)
    .optional()
    .default([]),
});

export const addGroupPlayerSchema = z.object({
  displayName: z.string().trim().min(1).max(32),
  defaultInks: z.array(inkColorSchema).max(2).optional().default([]),
  avatarColor: z.string().trim().max(24).optional().default("#d99b26"),
  contactId: z.string().min(1).max(80).nullable().optional(),
  email: z.string().trim().toLowerCase().email().max(160).nullable().optional(),
  decks: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        nickname: z.string().trim().max(60).nullable().optional(),
        inks: z.array(inkColorSchema).min(1).max(2),
        isDefault: z.boolean().optional().default(false),
      }),
    )
    .max(20)
    .optional(),
});

export const createPlayerDeckSchema = z.object({
  name: z.string().trim().min(1).max(60),
  nickname: z.string().trim().max(60).nullable().optional(),
  inks: z.array(inkColorSchema).min(1).max(2),
  isDefault: z.boolean().optional().default(false),
});

export const updatePlayerDeckSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  nickname: z.string().trim().max(60).nullable().optional(),
  inks: z.array(inkColorSchema).min(1).max(2).optional(),
  isDefault: z.boolean().optional(),
});

export const createGroupSessionSchema = z.object({
  name: z.string().trim().max(80).optional(),
});

export const saveGroupMatchSchema = z.object({
  id: z.string().min(1).max(80),
  mode: z.enum(["single_device", "multi_device"]),
  targetLore: z.number().int().min(1).max(200),
  totalRounds: z.number().int().min(1).max(500),
  durationSeconds: z.number().int().min(0).max(86400),
  sessionId: z.string().min(1).max(80).nullable().optional(),
  sessionRoundNumber: z.number().int().min(1).max(200).nullable().optional(),
  startedAt: z.string().min(1),
  finishedAt: z.string().min(1),
  effectsSummary: z.array(z.string().max(120)).max(50).optional().default([]),
  participants: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        groupPlayerId: z.string().min(1).max(80).nullable().optional(),
        playerName: z.string().trim().min(1).max(32),
        inks: z.array(inkColorSchema).max(2),
        deckId: z.string().min(1).max(80).nullable().optional(),
        deckName: z.string().trim().max(60).nullable().optional(),
        deckNickname: z.string().trim().max(60).nullable().optional(),
        finalLore: z.number().int().min(0).max(500),
        seatOrder: z.number().int().min(0).max(10),
        isWinner: z.boolean(),
      }),
    )
    .min(2)
    .max(5),
});

export type SaveGroupMatchInput = z.infer<typeof saveGroupMatchSchema>;

export function formatRoomCode(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.startsWith("LORC") && clean.length === 8) {
    return `LORC-${clean.slice(4)}`;
  }
  if (clean.length === 4) {
    return `LORC-${clean}`;
  }
  return raw.trim().toUpperCase();
}

export function generateShortCode(prefix: string, rng: () => number): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let suffix = "";
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(Math.min(Math.max(rng(), 0), 0.999999) * alphabet.length);
    suffix += alphabet[idx] ?? "2";
  }
  return `${prefix}-${suffix}`;
}
