import { Camera, Plus, Search, Sparkles, X } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { searchCatalog } from "../../domain/search.ts";
import type {
  CardEffectTemplate,
  CardType,
  CatalogCard,
  DurationType,
  EffectKind,
  TargetScope,
  TriggerPhase,
} from "../../domain/types.ts";
import { useMatchStore } from "../store/matchStore.ts";
import { INK_THEMES } from "../styles/inks.ts";

const CardScannerPanel = lazy(() =>
  import("./CardScannerPanel.tsx").then((m) => ({ default: m.CardScannerPanel })),
);

const CARD_TYPES: readonly CardType[] = ["Location", "Character", "Action", "Item"];

export function EffectPickerModal() {
  const { t, i18n } = useTranslation();
  const match = useMatchStore((s) => s.match);
  const catalog = useMatchStore((s) => s.catalog);
  const playerId = useMatchStore((s) => s.effectPickerPlayerId);
  const closeEffectPicker = useMatchStore((s) => s.closeEffectPicker);
  const attachEffectToMatch = useMatchStore((s) => s.attachEffectToMatch);

  const [tab, setTab] = useState<"catalog" | "camera" | "custom">("catalog");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<CardType | "ALL">("ALL");
  const [onlyWithEffects, setOnlyWithEffects] = useState(false);

  // Custom effect state
  const [customTitle, setCustomTitle] = useState("");
  const [customDesc, setCustomDesc] = useState("");
  const [customPhase, setCustomPhase] = useState<TriggerPhase>("START_OF_TURN");
  const [customDuration, setCustomDuration] = useState<DurationType>("PERSISTENT");
  const [customScope, setCustomScope] = useState<TargetScope>("OWNER");
  const [customTargetPlayerId, setCustomTargetPlayerId] = useState<string>("");
  const [customLoreDelta, setCustomLoreDelta] = useState<number>(1);

  const isPt = i18n.language !== "en";

  const results = useMemo(
    () =>
      searchCatalog(catalog, query, {
        cardType: typeFilter === "ALL" ? undefined : typeFilter,
        onlyWithEffects,
        limit: 30,
      }),
    [catalog, query, typeFilter, onlyWithEffects],
  );

  if (!match || !playerId) return null;

  const owner = match.players.find((p) => p.id === playerId);
  if (!owner) return null;

  const handleAttachTemplate = (card: CatalogCard, tpl: CardEffectTemplate) => {
    const localizedTitle = isPt && card.namePt ? card.namePt : card.nameEn;
    attachEffectToMatch({
      cardId: card.id,
      title: localizedTitle,
      description: isPt ? tpl.summaryPt : tpl.summaryEn,
      sourcePlayerId: owner.id,
      targetScope: tpl.targetScope,
      targetPlayerId:
        tpl.targetScope === "SPECIFIC_PLAYER"
          ? (match.players.find((p) => p.id !== owner.id)?.id ?? owner.id)
          : null,
      triggerPhase: tpl.triggerPhase,
      durationType: tpl.durationType,
      effectKind: tpl.effectKind,
      loreDelta: tpl.loreDelta,
    });
  };

  const handleAttachGenericCard = (card: CatalogCard) => {
    const localizedTitle = isPt && card.namePt ? card.namePt : card.nameEn;
    attachEffectToMatch({
      cardId: card.id,
      title: localizedTitle,
      description: card.textEn.slice(0, 200),
      sourcePlayerId: owner.id,
      targetScope: "OWNER",
      triggerPhase: "ON_EVENT",
      durationType: "EVENT_REMINDER",
      effectKind: "REMINDER",
      loreDelta: 0,
    });
  };

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customTitle.trim()) return;
    const effectKind: EffectKind =
      customLoreDelta > 0
        ? "LORE_GAIN"
        : customLoreDelta < 0
          ? "LORE_LOSS"
          : customPhase === "PASSIVE"
            ? "RESTRICTION"
            : "REMINDER";

    attachEffectToMatch({
      cardId: null,
      title: customTitle.trim(),
      description: customDesc.trim(),
      sourcePlayerId: owner.id,
      targetScope: customScope,
      targetPlayerId:
        customScope === "SPECIFIC_PLAYER"
          ? customTargetPlayerId || match.players[0]?.id || owner.id
          : null,
      triggerPhase: customPhase,
      durationType: customDuration,
      effectKind,
      loreDelta: customLoreDelta,
    });
    setCustomTitle("");
    setCustomDesc("");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="effect-picker-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="surface-vellum flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-white/15 p-4 shadow-2xl sm:p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="effect-picker-title" className="text-base font-bold text-amber-200">
              {t("effects.title")}
            </h2>
            <p className="text-xs text-slate-400">{t("effects.forPlayer", { name: owner.name })}</p>
          </div>
          <button
            type="button"
            onClick={closeEffectPicker}
            aria-label={t("history.close")}
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border border-white/10 bg-black/30 text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="mt-3 grid grid-cols-3 gap-2" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "catalog"}
            onClick={() => setTab("catalog")}
            className={`min-h-12 rounded-xl px-2 text-xs font-semibold transition sm:text-sm ${
              tab === "catalog"
                ? "bg-amber-500 text-slate-950"
                : "border border-white/10 bg-[#0d111a] text-slate-300"
            }`}
          >
            {t("effects.tabCatalog")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "camera"}
            onClick={() => setTab("camera")}
            className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold transition sm:text-sm ${
              tab === "camera"
                ? "bg-amber-500 text-slate-950"
                : "border border-white/10 bg-[#0d111a] text-slate-300"
            }`}
          >
            <Camera className="h-4 w-4" />
            {t("effects.tabCamera")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "custom"}
            onClick={() => setTab("custom")}
            className={`min-h-12 rounded-xl px-2 text-xs font-semibold transition sm:text-sm ${
              tab === "custom"
                ? "bg-amber-500 text-slate-950"
                : "border border-white/10 bg-[#0d111a] text-slate-300"
            }`}
          >
            {t("effects.tabCustom")}
          </button>
        </div>

        {tab === "camera" ? (
          <Suspense
            fallback={
              <div className="py-10 text-center text-xs text-slate-400">
                {t("scanner.initializing")}
              </div>
            }
          >
            <CardScannerPanel
              onAttachTemplate={handleAttachTemplate}
              onAttachGeneric={handleAttachGenericCard}
            />
          </Suspense>
        ) : tab === "catalog" ? (
          <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3">
            {/* Search Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("effects.searchPlaceholder")}
                aria-label={t("effects.searchPlaceholder")}
                className="min-h-12 w-full rounded-xl border border-white/15 bg-[#0b0f17] pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>

            {/* Filter Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-pressed={typeFilter === "ALL"}
                onClick={() => setTypeFilter("ALL")}
                className={`min-h-10 rounded-lg border px-3 text-xs font-medium ${
                  typeFilter === "ALL"
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-100"
                    : "border-white/10 bg-[#0d111a] text-slate-400"
                }`}
              >
                {t("effects.allTypes")}
              </button>
              {CARD_TYPES.map((ct) => (
                <button
                  key={ct}
                  type="button"
                  aria-pressed={typeFilter === ct}
                  onClick={() => setTypeFilter(ct)}
                  className={`min-h-10 rounded-lg border px-3 text-xs font-medium ${
                    typeFilter === ct
                      ? "border-amber-400/50 bg-amber-500/20 text-amber-100"
                      : "border-white/10 bg-[#0d111a] text-slate-400"
                  }`}
                >
                  {ct}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={onlyWithEffects}
                onClick={() => setOnlyWithEffects((v) => !v)}
                className={`ml-auto inline-flex min-h-10 items-center gap-1 rounded-lg border px-3 text-xs font-medium ${
                  onlyWithEffects
                    ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-100"
                    : "border-white/10 bg-[#0d111a] text-slate-400"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t("effects.onlyTemplates")}
              </button>
            </div>

            {/* Card Results */}
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {results.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">{t("effects.noResults")}</p>
              ) : (
                results.map((card) => (
                  <div key={card.id} className="rounded-xl border border-white/10 bg-[#0b0f17] p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-100">
                            {isPt && card.namePt ? card.namePt : card.nameEn}
                          </span>
                          {(isPt ? card.versionPt : card.versionEn) && (
                            <span className="text-xs text-slate-400">
                              — {isPt ? card.versionPt : card.versionEn}
                            </span>
                          )}
                        </div>
                        {card.namePt && (
                          <p className="text-[11px] text-slate-400">
                            {isPt
                              ? `${card.nameEn}${card.versionEn ? ` — ${card.versionEn}` : ""}`
                              : `${card.namePt}${card.versionPt ? ` — ${card.versionPt}` : ""}`}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                            {card.setCode}/{card.collectorNumber}
                          </span>
                          <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300">
                            {card.cardType}
                          </span>
                          {card.inkColors.map((ink) => (
                            <span
                              key={ink}
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${INK_THEMES[ink].badgeClass}`}
                            >
                              {t(`inks.${ink}`)}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {card.effectTemplates.length > 0 ? (
                      <div className="mt-2.5 space-y-1.5">
                        {card.effectTemplates.map((tpl) => (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => handleAttachTemplate(card, tpl)}
                            className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-amber-500/12 px-3 py-2 text-left text-xs text-amber-100 transition hover:bg-amber-500/22"
                          >
                            <span className="font-medium">
                              {isPt ? tpl.summaryPt : tpl.summaryEn}
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-500 px-2 py-1 font-bold text-slate-950">
                              <Plus className="h-3.5 w-3.5" />
                              {t("effects.attachTemplate")}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <p className="line-clamp-2 text-xs text-slate-400">{card.textEn}</p>
                        <button
                          type="button"
                          onClick={() => handleAttachGenericCard(card)}
                          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-white/15 bg-[#151b2a] px-3 text-xs font-semibold text-slate-200 hover:border-amber-400/40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {t("effects.attachAsReminder")}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleCustomSubmit} className="mt-3 space-y-3 overflow-y-auto pr-1">
            <div>
              <label
                htmlFor="custom-effect-title"
                className="block text-xs font-semibold text-slate-300"
              >
                {t("effects.customTitle")}
              </label>
              <input
                id="custom-effect-title"
                type="text"
                required
                maxLength={100}
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={t("effects.customTitlePlaceholder")}
                className="mt-1 min-h-12 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3.5 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="custom-effect-desc"
                className="block text-xs font-semibold text-slate-300"
              >
                {t("effects.customDesc")}
              </label>
              <input
                id="custom-effect-desc"
                type="text"
                maxLength={300}
                value={customDesc}
                onChange={(e) => setCustomDesc(e.target.value)}
                placeholder={t("effects.customDescPlaceholder")}
                className="mt-1 min-h-12 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3.5 text-sm text-slate-100 focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="custom-phase"
                  className="block text-xs font-semibold text-slate-300"
                >
                  {t("effects.phase")}
                </label>
                <select
                  id="custom-phase"
                  value={customPhase}
                  onChange={(e) => setCustomPhase(e.target.value as TriggerPhase)}
                  className="mt-1 min-h-12 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3 text-sm text-slate-100"
                >
                  {(["START_OF_TURN", "END_OF_TURN", "ON_EVENT", "PASSIVE"] as const).map((p) => (
                    <option key={p} value={p}>
                      {t(`effects.phases.${p}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="custom-duration"
                  className="block text-xs font-semibold text-slate-300"
                >
                  {t("effects.duration")}
                </label>
                <select
                  id="custom-duration"
                  value={customDuration}
                  onChange={(e) => setCustomDuration(e.target.value as DurationType)}
                  className="mt-1 min-h-12 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3 text-sm text-slate-100"
                >
                  {(
                    [
                      "PERSISTENT",
                      "THIS_TURN",
                      "UNTIL_NEXT_TURN",
                      "FULL_ROUND",
                      "EVENT_REMINDER",
                    ] as const
                  ).map((d) => (
                    <option key={d} value={d}>
                      {t(`effects.durations.${d}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="custom-scope"
                  className="block text-xs font-semibold text-slate-300"
                >
                  {t("effects.scope")}
                </label>
                <select
                  id="custom-scope"
                  value={customScope}
                  onChange={(e) => setCustomScope(e.target.value as TargetScope)}
                  className="mt-1 min-h-12 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3 text-sm text-slate-100"
                >
                  {(["OWNER", "ALL_OPPONENTS", "SPECIFIC_PLAYER", "ALL_PLAYERS"] as const).map(
                    (s) => (
                      <option key={s} value={s}>
                        {t(`effects.scopes.${s}`)}
                      </option>
                    ),
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="custom-lore-delta"
                  className="block text-xs font-semibold text-slate-300"
                >
                  {t("effects.loreDelta")}
                </label>
                <input
                  id="custom-lore-delta"
                  type="number"
                  min={-20}
                  max={20}
                  value={customLoreDelta}
                  onChange={(e) => setCustomLoreDelta(Number(e.target.value) || 0)}
                  className="mt-1 min-h-12 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3 font-mono text-sm text-slate-100"
                />
              </div>
            </div>

            {customScope === "SPECIFIC_PLAYER" && (
              <div>
                <label
                  htmlFor="custom-target-player"
                  className="block text-xs font-semibold text-slate-300"
                >
                  {t("effects.targetPlayer")}
                </label>
                <select
                  id="custom-target-player"
                  value={customTargetPlayerId || match.players[0]?.id || ""}
                  onChange={(e) => setCustomTargetPlayerId(e.target.value)}
                  className="mt-1 min-h-12 w-full rounded-xl border border-white/15 bg-[#0b0f17] px-3 text-sm text-slate-100"
                >
                  {match.players.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="submit"
              className="mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
            >
              <Plus className="h-4 w-4" />
              {t("effects.saveCustom")}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
