import type { CardEffectTemplate, CardType, InkColor } from "../domain/types.ts";

export interface CuratedPtBrEntry {
  /** Normalized "name_en" or "name_en|version_en" key */
  nameEn: string;
  versionEn?: string;
  namePt: string;
  versionPt?: string | null;
  aliasesPt: string[];
  effectOverrides?: Array<Omit<CardEffectTemplate, "id" | "cardId">>;
}

/**
 * Curated PT-BR translations (official Copag names + Brazilian Lorcana community aliases)
 * and structured semi-automatic effect templates.
 * Preserved automatically across Lorcast API sync runs.
 */
export const CURATED_PTBR_ENTRIES: readonly CuratedPtBrEntry[] = [
  {
    nameEn: "The Queen's Castle",
    versionEn: "Mirror Chamber",
    namePt: "Castelo da Rainha",
    versionPt: "Câmara do Espelho",
    aliasesPt: ["castelo", "castelo da rainha", "espelho", "rainha", "camara do espelho"],
    effectOverrides: [
      {
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        targetScope: "OWNER",
        loreDelta: 2,
        effectKind: "LORE_GAIN",
        summaryPt: "Fase Set: +2 Lore (e compre 1 carta por personagem aqui)",
        summaryEn: "Set Phase: +2 Lore (and draw 1 card per character here)",
      },
    ],
  },
  {
    nameEn: "McDuck Manor",
    versionEn: "Scrooge's Mansion",
    namePt: "Mansão Patinhas",
    versionPt: "Mansão do Tio Patinhas",
    aliasesPt: ["mansao", "patinhas", "tio patinhas", "mcduck", "mansao do tio patinhas"],
    effectOverrides: [
      {
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        targetScope: "OWNER",
        loreDelta: 2,
        effectKind: "LORE_GAIN",
        summaryPt: "Fase Set: +2 Lore passivo",
        summaryEn: "Set Phase: +2 passive Lore",
      },
    ],
  },
  {
    nameEn: "RLS Legacy",
    versionEn: "Solar Galleon",
    namePt: "RLS Legacy",
    versionPt: "Galeão Solar",
    aliasesPt: ["galeao", "galeao solar", "navio", "planeta do tesouro", "rls"],
    effectOverrides: [
      {
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        targetScope: "OWNER",
        loreDelta: 2,
        effectKind: "LORE_GAIN",
        summaryPt: "Fase Set: +2 Lore (personagens aqui ganham Evasive)",
        summaryEn: "Set Phase: +2 Lore (characters here gain Evasive)",
      },
    ],
  },
  {
    nameEn: "Fang",
    versionEn: "River City",
    namePt: "Presa",
    versionPt: "Cidade do Rio",
    aliasesPt: ["fang", "presa", "cidade do rio", "raya"],
  },
  {
    nameEn: "Never Land",
    versionEn: "Mermaid Lagoon",
    namePt: "Terra do Nunca",
    versionPt: "Lagoa das Sereias",
    aliasesPt: ["terra do nunca", "lagoa", "sereias", "peter pan"],
  },
  {
    nameEn: "Motunui",
    versionEn: "Island Paradise",
    namePt: "Motunui",
    versionPt: "Ilha Paradisíaca",
    aliasesPt: ["motunui", "ilha", "moana"],
  },
  {
    nameEn: "The Bayou",
    versionEn: "Mysterious Swamp",
    namePt: "O Pântano",
    versionPt: "Pântano Misterioso",
    aliasesPt: ["bayou", "pantano", "tiana"],
  },
  {
    nameEn: "Pride Lands",
    versionEn: "Pride Rock",
    namePt: "Terras do Reino",
    versionPt: "Pedra do Rei",
    aliasesPt: ["pedra do rei", "rei leao", "terras do reino", "simba"],
  },
  {
    nameEn: "The Library",
    versionEn: "A Gift for Belle",
    namePt: "A Biblioteca",
    versionPt: "Um Presente para Bela",
    aliasesPt: ["biblioteca", "bela", "fera", "presente para bela"],
  },
  {
    nameEn: "Sherwood Forest",
    versionEn: "Outlaw Hideaway",
    namePt: "Floresta de Sherwood",
    versionPt: "Esconderijo dos Foras da Lei",
    aliasesPt: ["sherwood", "floresta", "robin hood"],
  },
  {
    nameEn: "Tiana's Palace",
    versionEn: "Jazz Restaurant",
    namePt: "Palácio da Tiana",
    versionPt: "Restaurante de Jazz",
    aliasesPt: ["palacio da tiana", "restaurante", "jazz", "tiana"],
  },
  {
    nameEn: "Aladdin",
    versionEn: "Heroic Outlaw",
    namePt: "Aladdin",
    versionPt: "Fora da Lei Heroico",
    aliasesPt: ["aladim", "aladdin", "ladrao", "fora da lei"],
    effectOverrides: [
      {
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        targetScope: "OWNER",
        loreDelta: 2,
        effectKind: "LORE_GAIN",
        summaryPt: "Ao banir em desafio: você ganha +2 Lore",
        summaryEn: "When banishing in a challenge: gain +2 Lore",
      },
      {
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        targetScope: "ALL_OPPONENTS",
        loreDelta: -2,
        effectKind: "LORE_LOSS",
        summaryPt: "Ao banir em desafio: cada oponente perde 2 Lore",
        summaryEn: "When banishing in a challenge: each opponent loses 2 Lore",
      },
    ],
  },
  {
    nameEn: "Merlin",
    versionEn: "Goat",
    namePt: "Merlin",
    versionPt: "Cabra",
    aliasesPt: ["cabra", "bode", "merlin cabra", "merlin bode"],
    effectOverrides: [
      {
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        targetScope: "OWNER",
        loreDelta: 1,
        effectKind: "LORE_GAIN",
        summaryPt: "Ao entrar ou sair de jogo: +1 Lore",
        summaryEn: "When played or leaves play: +1 Lore",
      },
    ],
  },
  {
    nameEn: "Flynn Rider",
    versionEn: "Frenemy",
    namePt: "Flynn Rider",
    versionPt: "Amigo-Inimigo",
    aliasesPt: ["flynn", "jose bezerra", "enrolados", "rapunzel"],
    effectOverrides: [
      {
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        targetScope: "OWNER",
        loreDelta: 3,
        effectKind: "LORE_GAIN",
        summaryPt: "Fase Set: +3 Lore se tiver o personagem mais forte em jogo",
        summaryEn: "Set Phase: +3 Lore if you have the highest Strength character",
      },
    ],
  },
  {
    nameEn: "Beast",
    versionEn: "Tragic Hero",
    namePt: "Fera",
    versionPt: "Herói Trágico",
    aliasesPt: ["fera", "heroi tragico", "bela e a fera", "beast"],
    effectOverrides: [
      {
        triggerPhase: "START_OF_TURN",
        durationType: "PERSISTENT",
        targetScope: "OWNER",
        loreDelta: 0,
        effectKind: "REMINDER",
        summaryPt: "Fase Set: compre 1 carta (se sem dano) ou ganhe +4 Força",
        summaryEn: "Set Phase: draw 1 card (if undamaged) or gain +4 Strength",
      },
    ],
  },
  {
    nameEn: "Ursula",
    versionEn: "Power Hungry",
    namePt: "Úrsula",
    versionPt: "Sedenta de Poder",
    aliasesPt: ["ursula", "bruxa do mar", "pequena sereia"],
  },
  {
    nameEn: "Lucky Dime",
    namePt: "Moeda Número Um",
    aliasesPt: ["moeda", "moeda numero um", "moeda da sorte", "tio patinhas", "dime"],
    effectOverrides: [
      {
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        targetScope: "OWNER",
        loreDelta: 2,
        effectKind: "LORE_GAIN",
        summaryPt: "Ativar (2 Ink): ganhe Lore igual ao Lore do personagem escolhido",
        summaryEn: "Activate (2 Ink): gain Lore equal to chosen character's Lore",
      },
    ],
  },
  {
    nameEn: "Tamatoa",
    versionEn: "So Shiny!",
    namePt: "Tamatoa",
    versionPt: "Tão Brilhante!",
    aliasesPt: ["tamatoa", "caranguejo", "brilhante", "moana"],
  },
  {
    nameEn: "Elsa",
    versionEn: "Spirit of Winter",
    namePt: "Elsa",
    versionPt: "Espírito do Inverno",
    aliasesPt: ["elsa", "frozen", "rainha do gelo", "espirito do inverno"],
    effectOverrides: [
      {
        triggerPhase: "PASSIVE",
        durationType: "UNTIL_NEXT_TURN",
        targetScope: "ALL_OPPONENTS",
        loreDelta: 0,
        effectKind: "RESTRICTION",
        summaryPt: "Até 2 personagens oponentes não desviram no próximo turno",
        summaryEn: "Up to 2 opposing characters can't ready at start of their next turn",
      },
    ],
  },
  {
    nameEn: "Jasper",
    versionEn: "Common Crook",
    namePt: "Gaspar",
    versionPt: "Vigarista Comum",
    aliasesPt: ["gaspar", "jasper", "dalmatas", "nao pode questar"],
    effectOverrides: [
      {
        triggerPhase: "PASSIVE",
        durationType: "UNTIL_NEXT_TURN",
        targetScope: "SPECIFIC_PLAYER",
        loreDelta: 0,
        effectKind: "RESTRICTION",
        summaryPt: "Personagem escolhido não pode fazer Quest no próximo turno",
        summaryEn: "Chosen opposing character can't quest during their next turn",
      },
    ],
  },
  {
    nameEn: "John Silver",
    versionEn: "Alien Pirate",
    namePt: "John Silver",
    versionPt: "Pirata Alienígena",
    aliasesPt: ["john silver", "pirata", "reckless", "imprudente"],
    effectOverrides: [
      {
        triggerPhase: "PASSIVE",
        durationType: "UNTIL_NEXT_TURN",
        targetScope: "SPECIFIC_PLAYER",
        loreDelta: 0,
        effectKind: "RESTRICTION",
        summaryPt: "Personagem escolhido ganha Reckless no próximo turno",
        summaryEn: "Chosen opposing character gains Reckless during their next turn",
      },
    ],
  },
  {
    nameEn: "Pete",
    versionEn: "Games Referee",
    namePt: "Bafo",
    versionPt: "Árbitro dos Jogos",
    aliasesPt: ["bafo", "pete", "juiz", "arbitro", "sem acoes"],
    effectOverrides: [
      {
        triggerPhase: "PASSIVE",
        durationType: "UNTIL_NEXT_TURN",
        targetScope: "ALL_OPPONENTS",
        loreDelta: 0,
        effectKind: "RESTRICTION",
        summaryPt: "Oponentes não podem jogar Ações até o início do seu próximo turno",
        summaryEn: "Opponents can't play Actions until the start of your next turn",
      },
    ],
  },
  {
    nameEn: "Tinker Bell",
    versionEn: "Giant Fairy",
    namePt: "Sininho",
    versionPt: "Fada Gigante",
    aliasesPt: ["sininho", "fada gigante", "tinkerbell", "peter pan"],
  },
  {
    nameEn: "Rapunzel",
    versionEn: "Gifted with Healing",
    namePt: "Rapunzel",
    versionPt: "Dom da Cura",
    aliasesPt: ["rapunzel", "cura", "enrolados"],
  },
  {
    nameEn: "Stitch",
    versionEn: "Rock Star",
    namePt: "Stitch",
    versionPt: "Astro do Rock",
    aliasesPt: ["stitch", "rockstar", "astro do rock", "lilo"],
  },
  {
    nameEn: "Ariel",
    versionEn: "Spectacular Singer",
    namePt: "Ariel",
    versionPt: "Cantora Espetacular",
    aliasesPt: ["ariel", "pequena sereia", "cantora"],
  },
  {
    nameEn: "Cinderella",
    versionEn: "Ballroom Sensation",
    namePt: "Cinderela",
    versionPt: "Sensação do Baile",
    aliasesPt: ["cinderela", "baile", "cantora"],
  },
  {
    nameEn: "Belle",
    versionEn: "Strange but Special",
    namePt: "Bela",
    versionPt: "Estranha mas Especial",
    aliasesPt: ["bela", "bela e a fera", "especial"],
  },
  {
    nameEn: "Madam Mim",
    versionEn: "Fox",
    namePt: "Madame Min",
    versionPt: "Raposa",
    aliasesPt: ["madame min", "min raposa", "raposa"],
  },
  {
    nameEn: "Madam Mim",
    versionEn: "Snake",
    namePt: "Madame Min",
    versionPt: "Cobra",
    aliasesPt: ["madame min", "min cobra", "cobra"],
  },
  {
    nameEn: "Maleficent",
    versionEn: "Monstrous Dragon",
    namePt: "Malévola",
    versionPt: "Dragão Monstruoso",
    aliasesPt: ["malevola", "dragao", "bela adormecida"],
  },
  {
    nameEn: "Be Prepared",
    namePt: "Se Preparem",
    aliasesPt: ["se preparem", "scar", "rei leao", "board wipe", "limpa mesa"],
  },
  {
    nameEn: "A Whole New World",
    namePt: "Um Mundo Ideal",
    aliasesPt: ["mundo ideal", "um mundo ideal", "roda", "aladdin"],
  },
  {
    nameEn: "Friends on the Other Side",
    namePt: "Amigos do Outro Lado",
    aliasesPt: ["amigos do outro lado", "facilier", "compra 2"],
  },
  {
    nameEn: "Let It Go",
    namePt: "Livre Estou",
    aliasesPt: ["livre estou", "elsa", "frozen"],
  },
  {
    nameEn: "The Bare Necessities",
    namePt: "Somente o Necessário",
    aliasesPt: ["somente o necessario", "balu", "mogli"],
  },
  {
    nameEn: "Lilo",
    versionEn: "Making a Wish",
    namePt: "Lilo",
    versionPt: "Fazendo um Pedido",
    aliasesPt: ["lilo", "pedido", "aggro"],
  },
  {
    nameEn: "Daisy Duck",
    versionEn: "Donald's Date",
    namePt: "Margarida",
    versionPt: "Encontro do Donald",
    aliasesPt: ["margarida", "daisy", "donald", "aggro"],
  },
  {
    nameEn: "Robin Hood",
    versionEn: "Champion of Sherwood",
    namePt: "Robin Hood",
    versionPt: "Campeão de Sherwood",
    aliasesPt: ["robin hood", "campeao", "sherwood"],
  },
  {
    nameEn: "Maui",
    versionEn: "Hero to All",
    namePt: "Maui",
    versionPt: "Herói de Todos",
    aliasesPt: ["maui", "moana", "rush"],
  },
  {
    nameEn: "Diablo",
    versionEn: "Devoted Herald",
    namePt: "Diablo",
    versionPt: "Arauto Devotado",
    aliasesPt: ["diablo", "corvo", "malevola"],
    effectOverrides: [
      {
        triggerPhase: "ON_EVENT",
        durationType: "EVENT_REMINDER",
        targetScope: "OWNER",
        loreDelta: 0,
        effectKind: "REMINDER",
        summaryPt: "Exertado: compre 1 carta sempre que um oponente comprar carta",
        summaryEn: "Exerted: draw 1 card whenever an opponent draws a card",
      },
    ],
  },
  {
    nameEn: "Donald Duck",
    versionEn: "Pie Slinger",
    namePt: "Pato Donald",
    versionPt: "Arremessador de Tortas",
    aliasesPt: ["donald", "pato donald", "torta"],
  },
  {
    nameEn: "Hades",
    versionEn: "Infernal Schemer",
    namePt: "Hades",
    versionPt: "Conspirador Infernal",
    aliasesPt: ["hades", "hercules"],
  },
];

function makeLookupKey(nameEn: string, versionEn: string | null | undefined): string {
  const n = nameEn.trim().toLowerCase();
  const v = versionEn?.trim().toLowerCase() ?? "";
  return v ? `${n}|${v}` : n;
}

const curatedMap = new Map<string, CuratedPtBrEntry>();
for (const entry of CURATED_PTBR_ENTRIES) {
  curatedMap.set(makeLookupKey(entry.nameEn, entry.versionEn), entry);
}

export function findCuratedPtBr(
  nameEn: string,
  versionEn: string | null | undefined,
): CuratedPtBrEntry | undefined {
  return (
    curatedMap.get(makeLookupKey(nameEn, versionEn)) ?? curatedMap.get(makeLookupKey(nameEn, null))
  );
}

export function inferEffectTemplates(card: {
  id: string;
  cardType: CardType;
  loreValue: number | null;
  textEn: string;
  inkColors: InkColor[];
}): CardEffectTemplate[] {
  const templates: CardEffectTemplate[] = [];
  const lower = card.textEn.toLowerCase();

  // 1. Locations passively generate lore during the Set phase (Start of Turn)
  if (card.cardType === "Location" && card.loreValue && card.loreValue > 0) {
    templates.push({
      id: `${card.id}_loc_lore`,
      cardId: card.id,
      triggerPhase: "START_OF_TURN",
      durationType: "PERSISTENT",
      targetScope: "OWNER",
      loreDelta: card.loreValue,
      effectKind: "LORE_GAIN",
      summaryPt: `Fase Set (Location): +${card.loreValue} Lore no início do turno`,
      summaryEn: `Set Phase (Location): +${card.loreValue} Lore at start of turn`,
    });
  } else if (lower.includes("at the start of your turn")) {
    const gainMatch = lower.match(/gain (\d+) lore/);
    const loreDelta = gainMatch ? Number(gainMatch[1]) : 0;
    templates.push({
      id: `${card.id}_start_turn`,
      cardId: card.id,
      triggerPhase: "START_OF_TURN",
      durationType: "PERSISTENT",
      targetScope: "OWNER",
      loreDelta,
      effectKind: loreDelta > 0 ? "LORE_GAIN" : "REMINDER",
      summaryPt:
        loreDelta > 0
          ? `Início do turno: +${loreDelta} Lore`
          : "Lembrete no início do turno (ver texto da carta)",
      summaryEn:
        loreDelta > 0
          ? `Start of turn: +${loreDelta} Lore`
          : "Start of turn trigger (check card text)",
    });
  }

  // 2. End of turn triggers
  if (lower.includes("at the end of your turn")) {
    const gainMatch = lower.match(/gain (\d+) lore/);
    const loseMatch = lower.match(/each opponent loses (\d+) lore/);
    const loreDelta = loseMatch ? -Number(loseMatch[1]) : gainMatch ? Number(gainMatch[1]) : 0;
    templates.push({
      id: `${card.id}_end_turn`,
      cardId: card.id,
      triggerPhase: "END_OF_TURN",
      durationType: "PERSISTENT",
      targetScope: loseMatch ? "ALL_OPPONENTS" : "OWNER",
      loreDelta,
      effectKind: loreDelta < 0 ? "LORE_LOSS" : loreDelta > 0 ? "LORE_GAIN" : "REMINDER",
      summaryPt:
        loreDelta < 0
          ? `Fim do turno: oponentes perdem ${Math.abs(loreDelta)} Lore`
          : loreDelta > 0
            ? `Fim do turno: +${loreDelta} Lore`
            : "Lembrete no fim do turno",
      summaryEn:
        loreDelta < 0
          ? `End of turn: each opponent loses ${Math.abs(loreDelta)} Lore`
          : loreDelta > 0
            ? `End of turn: +${loreDelta} Lore`
            : "End of turn trigger",
    });
  }

  // 3. Opponent lore loss triggers (non-end-of-turn)
  const oppLose = lower.match(/each opponent loses (\d+) lore/);
  if (oppLose && !lower.includes("at the end of your turn")) {
    const amount = Number(oppLose[1]);
    templates.push({
      id: `${card.id}_opp_lose`,
      cardId: card.id,
      triggerPhase: "ON_EVENT",
      durationType: "EVENT_REMINDER",
      targetScope: "ALL_OPPONENTS",
      loreDelta: -amount,
      effectKind: "LORE_LOSS",
      summaryPt: `Cada oponente perde ${amount} Lore`,
      summaryEn: `Each opponent loses ${amount} Lore`,
    });
  }

  // 4. Restrictions ("can't quest", "gains reckless")
  if (lower.includes("can't quest") || lower.includes("gains reckless")) {
    const isReckless = lower.includes("gains reckless");
    templates.push({
      id: `${card.id}_restriction`,
      cardId: card.id,
      triggerPhase: "PASSIVE",
      durationType: "UNTIL_NEXT_TURN",
      targetScope: "SPECIFIC_PLAYER",
      loreDelta: 0,
      effectKind: "RESTRICTION",
      summaryPt: isReckless
        ? "Restrição: personagem ganha Reckless até o próximo turno"
        : "Restrição: personagem não pode fazer Quest até o próximo turno",
      summaryEn: isReckless
        ? "Restriction: character gains Reckless until next turn"
        : "Restriction: character can't quest until next turn",
    });
  }

  return templates;
}
