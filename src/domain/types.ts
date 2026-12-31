export type GameType = "lorcana" | "magic";

export type MagicFormat = "standard" | "commander" | "brawl" | "two_headed_giant" | "custom";

export type InkColor = "amber" | "amethyst" | "emerald" | "ruby" | "sapphire" | "steel";

export const ALL_INKS: readonly InkColor[] = [
  "amber",
  "amethyst",
  "emerald",
  "ruby",
  "sapphire",
  "steel",
] as const;

export type ManaColor = "white" | "blue" | "black" | "red" | "green" | "colorless";

export const ALL_MANA_COLORS: readonly ManaColor[] = [
  "white",
  "blue",
  "black",
  "red",
  "green",
  "colorless",
] as const;

export type MatchMode = "single_device" | "multi_device";

export type SeatRotation = 0 | 90 | 180 | 270;

export type TurnDirection = "clockwise" | "counterclockwise";

export type TableShape = "rectangular" | "round";

export interface PlayerDeck {
  id: string;
  groupPlayerId: string;
  name: string;
  nickname?: string | null;
  inks: InkColor[];
  isDefault: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export interface UserDeck {
  id: string;
  userId: string;
  name: string;
  nickname: string | null;
  inks: InkColor[];
  isDefault: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface ContactDeck {
  id: string;
  contactId: string;
  name: string;
  nickname: string | null;
  inks: InkColor[];
  isDefault: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface Contact {
  id: string;
  displayName: string;
  email: string | null;
  defaultInks: InkColor[];
  avatarColor: string;
  decks: ContactDeck[];
  createdAt?: string;
  updatedAt?: string;
}

export interface SessionSeatingState {
  tableShape: TableShape;
  turnDirection: TurnDirection;
  configured: boolean;
  seatOrder: Array<{
    name: string;
    groupPlayerId?: string | null;
    rotation: SeatRotation;
  }>;
}

export type TriggerPhase = "START_OF_TURN" | "END_OF_TURN" | "ON_EVENT" | "PASSIVE";

export type DurationType =
  "THIS_TURN" | "UNTIL_NEXT_TURN" | "FULL_ROUND" | "PERSISTENT" | "EVENT_REMINDER";

export type TargetScope = "OWNER" | "SPECIFIC_PLAYER" | "ALL_OPPONENTS" | "ALL_PLAYERS";

export type EffectKind = "LORE_GAIN" | "LORE_LOSS" | "LORE_MODIFIER" | "RESTRICTION" | "REMINDER";

export type CardType = "Character" | "Action" | "Item" | "Location";

export interface CardEffectTemplate {
  id: string;
  cardId: string;
  triggerPhase: TriggerPhase;
  durationType: DurationType;
  targetScope: TargetScope;
  loreDelta: number;
  effectKind: EffectKind;
  summaryPt: string;
  summaryEn: string;
}

export interface CatalogCard {
  id: string;
  setCode: string;
  setName: string;
  collectorNumber: string;
  nameEn: string;
  versionEn: string | null;
  cardType: CardType;
  inkColors: InkColor[];
  loreValue: number | null;
  cost: number | null;
  textEn: string;
  imageSmallUrl: string | null;
  layout: string;
  namePt: string | null;
  versionPt: string | null;
  aliasesPt: string[];
  effectTemplates: CardEffectTemplate[];
}

export interface PlayerConfig {
  id?: string;
  name: string;
  inks: InkColor[];
  manaColors?: ManaColor[];
  rotation?: SeatRotation;
  groupPlayerId?: string | null;
  deckId?: string | null;
  deckName?: string | null;
  deckNickname?: string | null;
}

export interface Player {
  id: string;
  name: string;
  inks: InkColor[];
  manaColors?: ManaColor[];
  lore: number;
  poison?: number;
  commanderDamage?: Record<string, number>;
  isMonarch?: boolean;
  seatOrder: number;
  rotation: SeatRotation;
  groupPlayerId?: string | null;
  deckId?: string | null;
  deckName?: string | null;
  deckNickname?: string | null;
}

export interface ActiveEffect {
  id: string;
  cardId: string | null;
  title: string;
  description: string;
  sourcePlayerId: string;
  targetScope: TargetScope;
  targetPlayerId: string | null;
  triggerPhase: TriggerPhase;
  durationType: DurationType;
  effectKind: EffectKind;
  loreDelta: number;
  appliedOnTurn: number;
  appliedOnRound: number;
}

export interface AttachEffectInput {
  id?: string;
  cardId?: string | null;
  title: string;
  description?: string;
  sourcePlayerId: string;
  targetScope: TargetScope;
  targetPlayerId?: string | null;
  triggerPhase: TriggerPhase;
  durationType: DurationType;
  effectKind: EffectKind;
  loreDelta: number;
}

export interface PendingTrigger {
  effectId: string;
  cardId: string | null;
  title: string;
  description: string;
  triggerPhase: "START_OF_TURN" | "END_OF_TURN";
  effectKind: EffectKind;
  sourcePlayerId: string;
  affectedPlayerIds: string[];
  loreDelta: number;
}

export type TriggerResolutionAction = "apply" | "skip" | "banish";

export interface TriggerResolutionDecision {
  effectId: string;
  action: TriggerResolutionAction;
}

export interface PendingTurnTransition {
  outgoingPlayerId: string;
  incomingPlayerId: string;
  incomingPlayerIndex: number;
  triggers: PendingTrigger[];
}

export type LogEntryType =
  | "MATCH_STARTED"
  | "LORE_CHANGE"
  | "POISON_CHANGE"
  | "COMMANDER_DAMAGE"
  | "MONARCH_CHANGED"
  | "TURN_CHANGED"
  | "EFFECT_ATTACHED"
  | "EFFECT_TRIGGERED"
  | "EFFECT_EXPIRED"
  | "EFFECT_REMOVED"
  | "VICTORY_REACHED"
  | "MATCH_CONTINUED"
  | "MATCH_FINISHED"
  | "EXTRA_TURNS_STARTED";

export interface LogEntry {
  id: string;
  timestamp: string;
  turnNumber: number;
  roundNumber: number;
  type: LogEntryType;
  playerId: string | null;
  loreDelta?: number;
  effectTitle?: string;
  reason?: string;
}

export interface RoundLoreSnapshot {
  roundNumber: number;
  loreByPlayerId: Record<string, number>;
}

export type TimerStatus = "idle" | "running" | "paused" | "expired";

export interface TimerState {
  enabled: boolean;
  durationSeconds: number;
  remainingSeconds: number;
  status: TimerStatus;
  warningThresholdSeconds: number;
  warningFired: boolean;
  expiredFired: boolean;
  extraTurnsEnabled: boolean;
  extraTurnsMax: number;
  extraTurnsActive: boolean;
  currentExtraTurn: number;
}

export type MatchStatus = "active" | "victory" | "finished";

export interface MatchSnapshot {
  players: Player[];
  activePlayerIndex: number;
  startingPlayerIndex: number;
  turnDirection: TurnDirection;
  tableShape?: TableShape;
  turnNumber: number;
  roundNumber: number;
  activeEffects: ActiveEffect[];
  pendingTransition: PendingTurnTransition | null;
  log: LogEntry[];
  roundHistory: RoundLoreSnapshot[];
  status: MatchStatus;
  winnerId: string | null;
  continuedAfterVictory: boolean;
  finishedAt: string | null;
  timer: TimerState;
}

export interface MatchState extends MatchSnapshot {
  id: string;
  gameType?: GameType;
  magicFormat?: MagicFormat | null;
  startingLife?: number;
  commanderDamageEnabled?: boolean;
  mode: MatchMode;
  targetLore: number;
  startedAt: string;
  sessionId?: string | null;
  sessionRoundNumber?: number | null;
  past: MatchSnapshot[];
  future: MatchSnapshot[];
}

export interface MatchConfig {
  id?: string;
  gameType?: GameType;
  magicFormat?: MagicFormat | null;
  startingLife?: number;
  commanderDamageEnabled?: boolean;
  mode?: MatchMode;
  players: PlayerConfig[];
  targetLore?: number;
  startingPlayerIndex?: number;
  turnDirection?: TurnDirection;
  tableShape?: TableShape;
  sessionId?: string | null;
  sessionRoundNumber?: number | null;
  timerDurationSeconds?: number;
  timerWarningSeconds?: number;
  extraTurnsEnabled?: boolean;
  extraTurnsMax?: number;
  startedAt?: string;
}
