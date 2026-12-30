import {
  BarChart3,
  BookUser,
  Check,
  GitMerge,
  History,
  KeyRound,
  Layers,
  Lock,
  Plus,
  Star,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ALL_INKS,
  formatTimerSeconds,
  type GroupStatsSummary,
  type StatsPeriodFilter,
  type StatsTableSizeFilter,
  type StoredMatchRecord,
} from "../../domain/index.ts";
import type { Contact, InkColor, PlayerDeck } from "../../domain/types.ts";
import { forgetGroupCode, loadSavedGroupCodes, rememberGroupCode } from "../storage/syncQueue.ts";
import { getAuthHeaders, useAuthStore } from "../store/authStore.ts";
import { useMatchStore } from "../store/matchStore.ts";
import { INK_THEMES } from "../styles/inks.ts";

interface GroupSummary {
  id: string;
  inviteCode: string;
  name: string;
  hasEditPin: boolean;
  createdAt: string;
  playerCount?: number;
  matchCount?: number;
  isLegacy?: boolean;
}

interface GroupPlayerDto {
  id: string;
  groupId: string;
  displayName: string;
  defaultInks: InkColor[];
  avatarColor: string;
  contactId?: string | null;
  email?: string | null;
  decks?: PlayerDeck[];
}

interface GroupDetailResponse {
  group: GroupSummary & { players: GroupPlayerDto[] };
  matches: StoredMatchRecord[];
  stats: GroupStatsSummary;
}

export function GroupsModal() {
  const { t } = useTranslation();
  const open = useMatchStore((s) => s.groupsModalOpen);
  const setGroupsModalOpen = useMatchStore((s) => s.setGroupsModalOpen);
  const applyGroupDraft = useMatchStore((s) => s.applyGroupDraft);
  const authUser = useAuthStore((s) => s.user);
  const contacts = useAuthStore((s) => s.contacts);
  const myDecks = useAuthStore((s) => s.myDecks);

  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<GroupDetailResponse | null>(null);
  const [innerTab, setInnerTab] = useState<"players" | "stats" | "history">("players");

  // Create / Join forms
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupPin, setNewGroupPin] = useState("");
  const [joinCode, setJoinCode] = useState("");

  // Inside-group controls
  const [newPlayerName, setNewPlayerName] = useState("");
  const [newPlayerInks, setNewPlayerInks] = useState<InkColor[]>(["amethyst"]);
  const [editPinInput, setEditPinInput] = useState("");
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [selectedDeckByPlayer, setSelectedDeckByPlayer] = useState<Record<string, string>>({});
  const [addingDeckForPlayerId, setAddingDeckForPlayerId] = useState<string | null>(null);
  const [newDeckName, setNewDeckName] = useState("");
  const [newDeckNickname, setNewDeckNickname] = useState("");
  const [newDeckInks, setNewDeckInks] = useState<InkColor[]>(["ruby", "amethyst"]);
  const [periodFilter, setPeriodFilter] = useState<StatsPeriodFilter>("all");
  const [tableFilter, setTableFilter] = useState<StatsTableSizeFilter>("all");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState<GroupSummary | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeSourceCode, setMergeSourceCode] = useState("");
  const [mergeSourcePin, setMergeSourcePin] = useState("");
  const [merging, setMerging] = useState(false);

  const fetchGroupsList = useCallback(async () => {
    const savedCodes = loadSavedGroupCodes();
    const query = savedCodes.length > 0 ? `?codes=${encodeURIComponent(savedCodes.join(","))}` : "";
    try {
      const res = await fetch(`/api/groups${query}`, {
        credentials: "same-origin",
        headers: getAuthHeaders(),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { groups?: GroupSummary[] };
      setGroups(data.groups ?? []);
    } catch {
      // offline
    }
  }, []);

  const fetchGroupDetail = useCallback(
    async (codeOrId: string, period = periodFilter, tableSize = tableFilter) => {
      setErrorMsg(null);
      try {
        const res = await fetch(
          `/api/groups/${encodeURIComponent(codeOrId)}?period=${period}&tableSize=${tableSize}`,
          { credentials: "same-origin", headers: getAuthHeaders() },
        );
        if (!res.ok) {
          setErrorMsg(t("modes.roomNotFound"));
          return;
        }
        const data = (await res.json()) as GroupDetailResponse;
        rememberGroupCode(data.group.inviteCode);
        setSelectedGroup(data);
        setSelectedPlayerIds(data.group.players.slice(0, 5).map((p) => p.id));
        const defaultDeckMap: Record<string, string> = {};
        for (const p of data.group.players) {
          const defaultDeck = p.decks?.find((d) => d.isDefault) ?? p.decks?.[0];
          if (defaultDeck) {
            defaultDeckMap[p.id] = defaultDeck.id;
          }
        }
        setSelectedDeckByPlayer((prev) => ({ ...defaultDeckMap, ...prev }));
        void fetchGroupsList();
      } catch {
        setErrorMsg(t("modes.roomError"));
      }
    },
    [fetchGroupsList, periodFilter, tableFilter, t],
  );

  useEffect(() => {
    if (open) {
      void fetchGroupsList();
    } else {
      setSelectedGroup(null);
      setErrorMsg(null);
      setStatusMsg(null);
      setConfirmDeleteGroup(null);
      setMergeOpen(false);
    }
  }, [open, fetchGroupsList]);

  if (!open) return null;

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newGroupName.trim().length < 2) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        credentials: "same-origin",
        headers: getAuthHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          name: newGroupName.trim(),
          editPin: newGroupPin.trim() || undefined,
        }),
      });
      if (!res.ok) {
        setErrorMsg("Could not create group");
        return;
      }
      const data = (await res.json()) as { group: GroupSummary };
      rememberGroupCode(data.group.inviteCode);
      setNewGroupName("");
      setNewGroupPin("");
      await fetchGroupDetail(data.group.inviteCode);
    } catch {
      setErrorMsg("Network error");
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    setStatusMsg(null);
    await fetchGroupDetail(joinCode.trim().toUpperCase());
    setJoinCode("");
  };

  const handleDeleteGroup = async (target: GroupSummary) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const headers: Record<string, string> = getAuthHeaders();
    if (editPinInput.trim()) headers["X-Group-Pin"] = editPinInput.trim();
    try {
      const res = await fetch(`/api/groups/${encodeURIComponent(target.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
        headers,
      });
      if (res.status === 403) {
        setErrorMsg(t("groups.pinError"));
        return;
      }
      if (!res.ok) {
        setErrorMsg("Could not delete group");
        return;
      }
      forgetGroupCode(target.inviteCode);
      setConfirmDeleteGroup(null);
      if (selectedGroup?.group.id === target.id) {
        setSelectedGroup(null);
      }
      await fetchGroupsList();
    } catch {
      setErrorMsg("Network error");
    }
  };

  const handleMergeGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !mergeSourceCode.trim()) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setMerging(true);
    const headers: Record<string, string> = getAuthHeaders({ "Content-Type": "application/json" });
    if (editPinInput.trim()) headers["X-Group-Pin"] = editPinInput.trim();

    try {
      const res = await fetch(`/api/groups/${encodeURIComponent(selectedGroup.group.id)}/merge`, {
        method: "POST",
        credentials: "same-origin",
        headers,
        body: JSON.stringify({
          sourceCodeOrId: mergeSourceCode.trim(),
          sourceEditPin: mergeSourcePin.trim() || undefined,
        }),
      });
      if (res.status === 403) {
        setErrorMsg(t("groups.pinError"));
        setMerging(false);
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(err.error ?? "Could not merge group");
        setMerging(false);
        return;
      }
      const data = (await res.json()) as {
        sourceInviteCode?: string;
        mergedMatchesCount?: number;
        mergedPlayersCount?: number;
      };
      if (data.sourceInviteCode) {
        forgetGroupCode(data.sourceInviteCode);
      }
      setMergeOpen(false);
      setMergeSourceCode("");
      setMergeSourcePin("");
      setMerging(false);
      setStatusMsg(
        t("groups.mergeSuccess", {
          matches: data.mergedMatchesCount ?? 0,
          players: data.mergedPlayersCount ?? 0,
        }),
      );
      await fetchGroupDetail(selectedGroup.group.id);
    } catch {
      setErrorMsg("Network error");
      setMerging(false);
    }
  };

  const handleAddMyself = async () => {
    if (!selectedGroup || !authUser) return;
    setErrorMsg(null);
    const headers: Record<string, string> = getAuthHeaders({ "Content-Type": "application/json" });
    if (editPinInput.trim()) headers["X-Group-Pin"] = editPinInput.trim();

    const defaultInks =
      myDecks.find((d) => d.isDefault)?.inks ??
      myDecks[0]?.inks ??
      (["amber", "steel"] as InkColor[]);
    const res = await fetch(`/api/groups/${encodeURIComponent(selectedGroup.group.id)}/players`, {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        displayName: authUser.displayName,
        defaultInks,
        email: authUser.email,
        decks: myDecks.map((d) => ({
          name: d.name,
          nickname: d.nickname ?? null,
          inks: d.inks,
          isDefault: d.isDefault,
        })),
      }),
    });
    if (res.status === 403) {
      setErrorMsg(t("groups.pinError"));
      return;
    }
    if (res.ok) {
      await fetchGroupDetail(selectedGroup.group.id);
    }
  };

  const handleAddPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !newPlayerName.trim()) return;
    setErrorMsg(null);
    const headers: Record<string, string> = getAuthHeaders({ "Content-Type": "application/json" });
    if (editPinInput.trim()) headers["X-Group-Pin"] = editPinInput.trim();

    const res = await fetch(`/api/groups/${encodeURIComponent(selectedGroup.group.id)}/players`, {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        displayName: newPlayerName.trim(),
        defaultInks: newPlayerInks,
      }),
    });
    if (res.status === 403) {
      setErrorMsg(t("groups.pinError"));
      return;
    }
    if (res.ok) {
      setNewPlayerName("");
      await fetchGroupDetail(selectedGroup.group.id);
    }
  };

  const handleRemovePlayer = async (playerId: string) => {
    if (!selectedGroup) return;
    const headers: Record<string, string> = getAuthHeaders();
    if (editPinInput.trim()) headers["X-Group-Pin"] = editPinInput.trim();
    const res = await fetch(
      `/api/groups/${encodeURIComponent(selectedGroup.group.id)}/players/${encodeURIComponent(playerId)}`,
      { method: "DELETE", credentials: "same-origin", headers },
    );
    if (res.status === 403) {
      setErrorMsg(t("groups.pinError"));
      return;
    }
    if (res.ok) {
      await fetchGroupDetail(selectedGroup.group.id);
    }
  };

  const handleDeleteMatch = async (matchId: string) => {
    if (!selectedGroup) return;
    const headers: Record<string, string> = getAuthHeaders();
    if (editPinInput.trim()) headers["X-Group-Pin"] = editPinInput.trim();
    const res = await fetch(
      `/api/groups/${encodeURIComponent(selectedGroup.group.id)}/matches/${encodeURIComponent(matchId)}`,
      { method: "DELETE", credentials: "same-origin", headers },
    );
    if (res.status === 403) {
      setErrorMsg(t("groups.pinError"));
      return;
    }
    if (res.ok) {
      await fetchGroupDetail(selectedGroup.group.id);
    }
  };

  const toggleSelectPlayer = (id: string) => {
    setSelectedPlayerIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const toggleNewPlayerInk = (ink: InkColor) => {
    setNewPlayerInks((prev) => {
      if (prev.includes(ink)) return prev.filter((i) => i !== ink);
      if (prev.length >= 2) {
        const second = prev[1];
        return second ? [second, ink] : [ink];
      }
      return [...prev, ink];
    });
  };

  const toggleNewDeckInk = (ink: InkColor) => {
    setNewDeckInks((prev) => {
      if (prev.includes(ink)) {
        if (prev.length <= 1) return prev;
        return prev.filter((i) => i !== ink);
      }
      if (prev.length >= 2) {
        const second = prev[1];
        return second ? [second, ink] : [ink];
      }
      return [...prev, ink];
    });
  };

  const handleImportContact = async (contact: Contact) => {
    if (!selectedGroup) return;
    setErrorMsg(null);
    const headers: Record<string, string> = getAuthHeaders({ "Content-Type": "application/json" });
    if (editPinInput.trim()) headers["X-Group-Pin"] = editPinInput.trim();

    const res = await fetch(`/api/groups/${encodeURIComponent(selectedGroup.group.id)}/players`, {
      method: "POST",
      credentials: "same-origin",
      headers,
      body: JSON.stringify({
        displayName: contact.displayName,
        defaultInks: contact.defaultInks,
        avatarColor: contact.avatarColor,
        contactId: contact.id,
        email: contact.email,
        decks: contact.decks.map((d) => ({
          name: d.name,
          nickname: d.nickname,
          inks: d.inks,
          isDefault: d.isDefault,
        })),
      }),
    });
    if (res.status === 403) {
      setErrorMsg(t("groups.pinError"));
      return;
    }
    if (res.ok) {
      await fetchGroupDetail(selectedGroup.group.id);
    }
  };

  const handleAddDeck = async (e: React.FormEvent, playerId: string) => {
    e.preventDefault();
    if (!selectedGroup || !newDeckName.trim() || newDeckInks.length === 0) return;
    setErrorMsg(null);
    const headers: Record<string, string> = getAuthHeaders({ "Content-Type": "application/json" });
    if (editPinInput.trim()) headers["X-Group-Pin"] = editPinInput.trim();

    const res = await fetch(
      `/api/groups/${encodeURIComponent(selectedGroup.group.id)}/players/${encodeURIComponent(playerId)}/decks`,
      {
        method: "POST",
        credentials: "same-origin",
        headers,
        body: JSON.stringify({
          name: newDeckName.trim(),
          nickname: newDeckNickname.trim() || null,
          inks: newDeckInks,
          isDefault: false,
        }),
      },
    );
    if (res.status === 403) {
      setErrorMsg(t("groups.pinError"));
      return;
    }
    if (res.ok) {
      const data = (await res.json()) as { deck?: PlayerDeck };
      if (data.deck) {
        setSelectedDeckByPlayer((prev) => ({ ...prev, [playerId]: data.deck?.id ?? "" }));
      }
      setNewDeckName("");
      setNewDeckNickname("");
      setAddingDeckForPlayerId(null);
      await fetchGroupDetail(selectedGroup.group.id);
    }
  };

  const handleSetDefaultDeck = async (playerId: string, deckId: string) => {
    if (!selectedGroup) return;
    setErrorMsg(null);
    const headers: Record<string, string> = getAuthHeaders({ "Content-Type": "application/json" });
    if (editPinInput.trim()) headers["X-Group-Pin"] = editPinInput.trim();

    const res = await fetch(
      `/api/groups/${encodeURIComponent(selectedGroup.group.id)}/players/${encodeURIComponent(playerId)}/decks/${encodeURIComponent(deckId)}`,
      {
        method: "PATCH",
        credentials: "same-origin",
        headers,
        body: JSON.stringify({ isDefault: true }),
      },
    );
    if (res.status === 403) {
      setErrorMsg(t("groups.pinError"));
      return;
    }
    if (res.ok) {
      setSelectedDeckByPlayer((prev) => ({ ...prev, [playerId]: deckId }));
      await fetchGroupDetail(selectedGroup.group.id);
    }
  };

  const handleDeleteDeck = async (playerId: string, deckId: string) => {
    if (!selectedGroup) return;
    setErrorMsg(null);
    const headers: Record<string, string> = getAuthHeaders();
    if (editPinInput.trim()) headers["X-Group-Pin"] = editPinInput.trim();

    const res = await fetch(
      `/api/groups/${encodeURIComponent(selectedGroup.group.id)}/players/${encodeURIComponent(playerId)}/decks/${encodeURIComponent(deckId)}`,
      { method: "DELETE", credentials: "same-origin", headers },
    );
    if (res.status === 403) {
      setErrorMsg(t("groups.pinError"));
      return;
    }
    if (res.ok) {
      await fetchGroupDetail(selectedGroup.group.id);
    }
  };

  const handleLoadIntoMatch = () => {
    if (!selectedGroup) return;
    const chosen = selectedGroup.group.players.filter((p) => selectedPlayerIds.includes(p.id));
    if (chosen.length < 2 || chosen.length > 5) return;
    applyGroupDraft({
      groupId: selectedGroup.group.id,
      groupName: selectedGroup.group.name,
      editPin: editPinInput.trim() || undefined,
      players: chosen.map((p) => {
        const chosenDeckId = selectedDeckByPlayer[p.id];
        const chosenDeck = p.decks?.find((d) => d.id === chosenDeckId) ?? null;
        return {
          groupPlayerId: p.id,
          name: p.displayName,
          inks: chosenDeck ? chosenDeck.inks : p.defaultInks,
          deckId: chosenDeck ? chosenDeck.id : null,
          deckName: chosenDeck ? chosenDeck.name : null,
          deckNickname: chosenDeck ? (chosenDeck.nickname ?? null) : null,
          decks: p.decks ?? [],
        };
      }),
    });
  };

  const otherGroups = selectedGroup ? groups.filter((g) => g.id !== selectedGroup.group.id) : [];
  const isSelfInGroup =
    Boolean(authUser) &&
    Boolean(
      selectedGroup?.group.players.some(
        (gp) =>
          (gp.email &&
            authUser?.email &&
            gp.email.trim().toLowerCase() === authUser.email.trim().toLowerCase()) ||
          gp.displayName.trim().toLowerCase() === authUser?.displayName.trim().toLowerCase(),
      ),
    );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="groups-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-2 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="surface-vellum flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl border border-white/15 p-4 shadow-2xl sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <h2 id="groups-modal-title" className="text-base font-bold text-amber-200 sm:text-lg">
              {selectedGroup ? selectedGroup.group.name : t("groups.title")}
            </h2>
            <p className="text-xs text-slate-400">
              {selectedGroup
                ? `${t("groups.inviteCode")}: ${selectedGroup.group.inviteCode}`
                : t("groups.subtitle")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedGroup && (
              <>
                <button
                  type="button"
                  data-testid="toggle-merge-group-btn"
                  onClick={() => {
                    setMergeOpen((v) => !v);
                    setConfirmDeleteGroup(null);
                    if (!mergeSourceCode && otherGroups[0]) {
                      setMergeSourceCode(otherGroups[0].inviteCode);
                    }
                  }}
                  className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                    mergeOpen
                      ? "border-amber-400 bg-amber-500/20 text-amber-100"
                      : "border-amber-400/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20"
                  }`}
                >
                  <GitMerge className="h-3.5 w-3.5" />
                  <span>{t("groups.mergeAction")}</span>
                </button>
                <button
                  type="button"
                  data-testid="delete-selected-group-btn"
                  onClick={() => {
                    setConfirmDeleteGroup(selectedGroup.group);
                    setMergeOpen(false);
                  }}
                  aria-label={t("groups.deleteGroup")}
                  title={t("groups.deleteGroup")}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGroup(null);
                    setErrorMsg(null);
                    setStatusMsg(null);
                    setMergeOpen(false);
                    setConfirmDeleteGroup(null);
                  }}
                  className="min-h-11 rounded-xl border border-white/10 bg-[#141926] px-3 text-xs font-semibold text-slate-200"
                >
                  {t("groups.myGroups")}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setGroupsModalOpen(false)}
              aria-label={t("history.close")}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-white/10 bg-black/30 text-slate-300 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-3 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {statusMsg && (
          <div className="mt-3 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-medium text-emerald-100">
            {statusMsg}
          </div>
        )}

        {confirmDeleteGroup && (
          <div
            data-testid="confirm-delete-group-banner"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/50 bg-rose-950/60 px-3.5 py-2.5 text-xs text-rose-100"
          >
            <span>{t("groups.deleteGroupConfirm", { name: confirmDeleteGroup.name })}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteGroup(null)}
                className="min-h-9 rounded-lg border border-white/15 bg-black/30 px-3 text-xs text-slate-200"
              >
                {t("decks.cancel")}
              </button>
              <button
                type="button"
                data-testid="confirm-delete-group-btn"
                onClick={() => void handleDeleteGroup(confirmDeleteGroup)}
                className="min-h-9 rounded-lg bg-rose-500 px-3 text-xs font-bold text-white hover:bg-rose-400"
              >
                {t("groups.confirmDelete")}
              </button>
            </div>
          </div>
        )}

        {!selectedGroup ? (
          <div className="mt-4 flex-1 space-y-5 overflow-y-auto pr-1">
            {/* Existing communities */}
            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {t("groups.myGroups")}
              </h3>
              {groups.length === 0 ? (
                <p className="rounded-xl border border-white/10 bg-[#0b0f17] p-4 text-xs text-slate-400">
                  {t("groups.noGroups")}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {groups.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2.5 transition hover:border-amber-400/45"
                    >
                      <button
                        type="button"
                        onClick={() => void fetchGroupDetail(g.inviteCode)}
                        className="flex min-h-12 flex-1 flex-col items-start justify-center text-left"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-100">{g.name}</span>
                          {g.isLegacy && (
                            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                              {t("groups.legacyBadge")}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-mono text-amber-300">{g.inviteCode}</span>
                          {(g.playerCount !== undefined || g.matchCount !== undefined) && (
                            <span className="text-slate-400">
                              {t("groups.summaryCounts", {
                                players: g.playerCount ?? 0,
                                matches: g.matchCount ?? 0,
                              })}
                            </span>
                          )}
                        </div>
                      </button>
                      <div className="flex items-center gap-1">
                        {g.hasEditPin && <Lock className="h-4 w-4 text-slate-400" />}
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteGroup(g)}
                          aria-label={`${t("groups.deleteGroup")} ${g.name}`}
                          title={t("groups.deleteGroup")}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Join by Invite Code */}
            <form
              onSubmit={(e) => void handleJoinByCode(e)}
              className="space-y-2 rounded-xl border border-white/10 bg-[#0b0f17] p-4"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                {t("groups.joinByCode")}
              </h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder={t("groups.joinPlaceholder")}
                  aria-label={t("groups.joinByCode")}
                  className="min-h-12 flex-1 rounded-xl border border-white/15 bg-[#141926] px-3.5 font-mono text-sm uppercase text-slate-100"
                />
                <button
                  type="submit"
                  className="min-h-12 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 text-sm font-semibold text-amber-200 hover:bg-amber-500/25"
                >
                  {t("groups.joinBtn")}
                </button>
              </div>
            </form>

            {/* Create Group */}
            <form
              onSubmit={(e) => void handleCreateGroup(e)}
              className="space-y-3 rounded-xl border border-white/10 bg-[#0b0f17] p-4"
            >
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                {t("groups.createGroup")}
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder={t("groups.groupNamePlaceholder")}
                  aria-label={t("groups.groupName")}
                  className="min-h-12 rounded-xl border border-white/15 bg-[#141926] px-3.5 text-sm text-slate-100"
                />
                <input
                  type="password"
                  maxLength={12}
                  value={newGroupPin}
                  onChange={(e) => setNewGroupPin(e.target.value)}
                  placeholder={t("groups.optionalPin")}
                  aria-label={t("groups.optionalPin")}
                  className="min-h-12 rounded-xl border border-white/15 bg-[#141926] px-3.5 text-sm text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 hover:bg-amber-400"
              >
                <Plus className="h-4 w-4" />
                {t("groups.createBtn")}
              </button>
            </form>
          </div>
        ) : (
          <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3">
            {/* Merge Old Group Panel */}
            {mergeOpen && (
              <form
                data-testid="merge-group-form"
                onSubmit={(e) => void handleMergeGroup(e)}
                className="space-y-2.5 rounded-xl border border-amber-400/40 bg-amber-500/[0.08] p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                    <GitMerge className="h-4 w-4" />
                    {t("groups.mergeTitle")}
                  </p>
                  <button
                    type="button"
                    onClick={() => setMergeOpen(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-[11px] text-slate-300">{t("groups.mergeHint")}</p>
                <div className="flex flex-wrap gap-2">
                  {otherGroups.length > 0 ? (
                    <select
                      aria-label={t("groups.mergeSelectLabel")}
                      value={mergeSourceCode}
                      onChange={(e) => setMergeSourceCode(e.target.value)}
                      className="min-h-10 flex-1 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 text-xs text-slate-100"
                    >
                      <option value="">{t("groups.mergeSelectLabel")}</option>
                      {otherGroups.map((og) => (
                        <option key={og.id} value={og.inviteCode}>
                          {og.name} ({og.inviteCode}
                          {og.isLegacy ? ` • ${t("groups.legacyBadge")}` : ""})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={mergeSourceCode}
                      onChange={(e) => setMergeSourceCode(e.target.value)}
                      placeholder={t("groups.joinPlaceholder")}
                      className="min-h-10 flex-1 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 font-mono text-xs uppercase text-slate-100"
                    />
                  )}
                  <input
                    type="password"
                    value={mergeSourcePin}
                    onChange={(e) => setMergeSourcePin(e.target.value)}
                    placeholder={t("groups.optionalPin")}
                    className="min-h-10 w-36 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 text-xs text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={merging || !mergeSourceCode.trim()}
                    data-testid="confirm-merge-group-btn"
                    className="min-h-10 rounded-lg bg-amber-500 px-4 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {t("groups.mergeConfirm")}
                  </button>
                </div>
              </form>
            )}

            {/* Group Pin input if protected */}
            {selectedGroup.group.hasEditPin && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/5 px-3 py-2">
                <KeyRound className="h-4 w-4 text-amber-300" />
                <input
                  type="password"
                  value={editPinInput}
                  onChange={(e) => setEditPinInput(e.target.value)}
                  placeholder={t("groups.pinPrompt")}
                  aria-label={t("groups.pinPrompt")}
                  className="min-h-10 flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
            )}

            {/* Tabs */}
            <div className="grid grid-cols-3 gap-2" role="tablist">
              {(
                [
                  { id: "players", label: t("groups.tabPlayers"), icon: Users },
                  { id: "stats", label: t("groups.tabStats"), icon: BarChart3 },
                  { id: "history", label: t("groups.tabHistory"), icon: History },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={innerTab === id}
                  onClick={() => setInnerTab(id)}
                  className={`inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl text-xs font-semibold sm:text-sm ${
                    innerTab === id
                      ? "bg-amber-500 text-slate-950"
                      : "border border-white/10 bg-[#0d111a] text-slate-300"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {label}
                </button>
              ))}
            </div>

            {innerTab === "players" && (
              <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-400">{t("groups.selectPlayersHint")}</p>
                  {authUser && !isSelfInGroup && (
                    <button
                      type="button"
                      onClick={() => void handleAddMyself()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-100 hover:bg-emerald-500/25"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      {t("groups.addMeWithDecks", { name: authUser.displayName })}
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {selectedGroup.group.players.map((p) => {
                    const checked = selectedPlayerIds.includes(p.id);
                    const playerDecks = p.decks ?? [];
                    const selectedDeckId = selectedDeckByPlayer[p.id] ?? "";
                    const isAddingDeck = addingDeckForPlayerId === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`space-y-2 rounded-xl border p-3 ${
                          checked
                            ? "border-amber-400/50 bg-amber-500/10"
                            : "border-white/10 bg-[#0b0f17]"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => toggleSelectPlayer(p.id)}
                            className="flex min-h-10 flex-1 items-center gap-2.5 text-left"
                          >
                            <span
                              className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                                checked
                                  ? "border-amber-400 bg-amber-500 text-slate-950"
                                  : "border-white/20 bg-[#141926]"
                              }`}
                            >
                              {checked && <Check className="h-4 w-4" />}
                            </span>
                            <span className="font-semibold text-slate-100">{p.displayName}</span>
                            <div className="flex gap-1">
                              {p.defaultInks.map((ink) => (
                                <span
                                  key={ink}
                                  className={`h-2.5 w-2.5 rounded-full ${INK_THEMES[ink].dotClass}`}
                                />
                              ))}
                            </div>
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setAddingDeckForPlayerId(isAddingDeck ? null : p.id);
                                setNewDeckName("");
                                setNewDeckInks(
                                  p.defaultInks.length > 0 ? p.defaultInks : ["ruby", "amethyst"],
                                );
                              }}
                              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-white/10 bg-[#141926] px-2.5 text-[11px] font-semibold text-amber-200 hover:border-amber-400/40"
                            >
                              <Plus className="h-3 w-3" />
                              {t("decks.addDeck")}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemovePlayer(p.id)}
                              aria-label={`Remove ${p.displayName}`}
                              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {/* Saved Decks for Player */}
                        {playerDecks.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pl-8">
                            {playerDecks.map((deck) => {
                              const isChosen = selectedDeckId === deck.id;
                              return (
                                <div
                                  key={deck.id}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] ${
                                    isChosen
                                      ? "border-amber-400/60 bg-amber-500/20 text-amber-100"
                                      : "border-white/10 bg-[#141926] text-slate-300"
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedDeckByPlayer((prev) => ({
                                        ...prev,
                                        [p.id]: isChosen ? "" : deck.id,
                                      }))
                                    }
                                    className="inline-flex items-center gap-1.5 font-medium"
                                  >
                                    <Layers className="h-3 w-3 text-amber-300" />
                                    <span>
                                      {deck.nickname
                                        ? `${deck.nickname} (${deck.name})`
                                        : deck.name}
                                    </span>
                                    <span className="flex gap-0.5">
                                      {deck.inks.map((ink) => (
                                        <span
                                          key={ink}
                                          className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`}
                                        />
                                      ))}
                                    </span>
                                  </button>
                                  {!deck.isDefault && (
                                    <button
                                      type="button"
                                      onClick={() => void handleSetDefaultDeck(p.id, deck.id)}
                                      title={t("decks.setDefault")}
                                      aria-label={t("decks.setDefault")}
                                      className="ml-0.5 rounded p-0.5 text-slate-400 hover:text-amber-300"
                                    >
                                      <Star className="h-3 w-3" />
                                    </button>
                                  )}
                                  {deck.isDefault && (
                                    <Star
                                      className="ml-0.5 h-3 w-3 fill-amber-400 text-amber-400"
                                      aria-label={t("decks.defaultBadge")}
                                    />
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteDeck(p.id, deck.id)}
                                    aria-label={`Delete deck ${deck.name}`}
                                    className="rounded p-0.5 text-slate-500 hover:text-rose-300"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Inline Add Deck Form */}
                        {isAddingDeck && (
                          <form
                            onSubmit={(e) => void handleAddDeck(e, p.id)}
                            className="ml-8 space-y-2 rounded-xl border border-amber-400/30 bg-[#141926] p-2.5"
                          >
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                required
                                maxLength={60}
                                value={newDeckName}
                                onChange={(e) => setNewDeckName(e.target.value)}
                                placeholder={t("decks.deckNamePlaceholder")}
                                aria-label={t("decks.deckNamePlaceholder")}
                                className="min-h-10 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 text-xs text-slate-100"
                              />
                              <input
                                type="text"
                                maxLength={60}
                                value={newDeckNickname}
                                onChange={(e) => setNewDeckNickname(e.target.value)}
                                placeholder={t("decks.deckNicknamePlaceholder")}
                                aria-label={t("decks.deckNicknamePlaceholder")}
                                className="min-h-10 rounded-lg border border-white/15 bg-[#0b0f17] px-2.5 text-xs text-slate-100"
                              />
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap gap-1">
                                {ALL_INKS.map((ink) => (
                                  <button
                                    key={ink}
                                    type="button"
                                    aria-pressed={newDeckInks.includes(ink)}
                                    onClick={() => toggleNewDeckInk(ink)}
                                    className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2 text-[11px] ${
                                      newDeckInks.includes(ink)
                                        ? INK_THEMES[ink].badgeClass
                                        : "border-white/10 bg-[#0b0f17] text-slate-400"
                                    }`}
                                  >
                                    <span
                                      className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`}
                                    />
                                    {t(`inks.${ink}`)}
                                  </button>
                                ))}
                              </div>
                              <button
                                type="submit"
                                className="min-h-9 rounded-lg bg-amber-500 px-3 text-xs font-bold text-slate-950 hover:bg-amber-400"
                              >
                                {t("decks.saveDeck")}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })}
                </div>

                {selectedPlayerIds.length >= 2 && (
                  <button
                    type="button"
                    onClick={handleLoadIntoMatch}
                    className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 hover:bg-amber-400"
                  >
                    {t("groups.loadIntoMatch", { count: selectedPlayerIds.length })}
                  </button>
                )}

                {/* Import from Contacts (with their Decks & Nicknames) */}
                {contacts.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] p-3.5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                      <BookUser className="h-3.5 w-3.5" />
                      {t("contacts.addToGroup")}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {contacts
                        .filter(
                          (ct) =>
                            !selectedGroup.group.players.some(
                              (gp) =>
                                gp.contactId === ct.id ||
                                gp.displayName.trim().toLowerCase() ===
                                  ct.displayName.trim().toLowerCase(),
                            ),
                        )
                        .map((ct) => (
                          <button
                            key={ct.id}
                            type="button"
                            onClick={() => void handleImportContact(ct)}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-amber-400/35 bg-[#0b0f17] px-2.5 text-xs font-medium text-amber-100 hover:bg-amber-500/20"
                          >
                            <Plus className="h-3 w-3 text-amber-300" />
                            <span>{ct.displayName}</span>
                            {ct.decks.length > 0 && (
                              <span className="text-[10px] text-slate-400">
                                ({ct.decks.length})
                              </span>
                            )}
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                {/* Add Recurring Player */}
                <form
                  onSubmit={(e) => void handleAddPlayer(e)}
                  className="space-y-2.5 rounded-xl border border-white/10 bg-[#0b0f17] p-3.5"
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newPlayerName}
                      onChange={(e) => setNewPlayerName(e.target.value)}
                      placeholder={t("groups.addPlayerPlaceholder")}
                      aria-label={t("groups.addPlayerPlaceholder")}
                      className="min-h-12 flex-1 rounded-xl border border-white/15 bg-[#141926] px-3 text-sm text-slate-100"
                    />
                    <button
                      type="submit"
                      className="min-h-12 rounded-xl border border-amber-400/40 bg-amber-500/15 px-4 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
                    >
                      {t("groups.addPlayer")}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_INKS.map((ink) => (
                      <button
                        key={ink}
                        type="button"
                        aria-pressed={newPlayerInks.includes(ink)}
                        onClick={() => toggleNewPlayerInk(ink)}
                        className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2 text-xs ${
                          newPlayerInks.includes(ink)
                            ? INK_THEMES[ink].badgeClass
                            : "border-white/10 bg-[#141926] text-slate-400"
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`} />
                        {t(`inks.${ink}`)}
                      </button>
                    ))}
                  </div>
                </form>
              </div>
            )}

            {innerTab === "stats" && (
              <div className="flex-1 space-y-4 overflow-y-auto pr-1">
                {/* Filters */}
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="Period filter"
                    value={periodFilter}
                    onChange={(e) => {
                      const next = e.target.value as StatsPeriodFilter;
                      setPeriodFilter(next);
                      void fetchGroupDetail(selectedGroup.group.id, next, tableFilter);
                    }}
                    className="min-h-11 rounded-xl border border-white/15 bg-[#0b0f17] px-3 text-xs text-slate-200"
                  >
                    <option value="all">{t("groups.periodAll")}</option>
                    <option value="7d">{t("groups.period7d")}</option>
                    <option value="30d">{t("groups.period30d")}</option>
                    <option value="90d">{t("groups.period90d")}</option>
                  </select>

                  <select
                    aria-label="Table size filter"
                    value={tableFilter}
                    onChange={(e) => {
                      const next = e.target.value as StatsTableSizeFilter;
                      setTableFilter(next);
                      void fetchGroupDetail(selectedGroup.group.id, periodFilter, next);
                    }}
                    className="min-h-11 rounded-xl border border-white/15 bg-[#0b0f17] px-3 text-xs text-slate-200"
                  >
                    <option value="all">{t("groups.tableAll")}</option>
                    <option value="1v1">{t("groups.table1v1")}</option>
                    <option value="multiplayer">{t("groups.tableMulti")}</option>
                  </select>
                </div>

                {/* Totals */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-white/10 bg-[#0b0f17] p-3">
                    <p className="text-[11px] text-slate-400">{t("groups.totalMatches")}</p>
                    <p className="font-mono text-lg font-bold text-amber-200">
                      {selectedGroup.stats.totalMatches}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#0b0f17] p-3">
                    <p className="text-[11px] text-slate-400">{t("groups.avgRounds")}</p>
                    <p className="font-mono text-lg font-bold text-slate-100">
                      {selectedGroup.stats.avgRounds}
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#0b0f17] p-3">
                    <p className="text-[11px] text-slate-400">{t("groups.avgDuration")}</p>
                    <p className="font-mono text-lg font-bold text-slate-100">
                      {formatTimerSeconds(selectedGroup.stats.avgDurationSeconds)}
                    </p>
                  </div>
                </div>

                {/* Leaderboard */}
                <div className="space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Trophy className="h-3.5 w-3.5 text-amber-300" />
                    {t("groups.leaderboard")}
                  </h3>
                  {selectedGroup.stats.leaderboard.length === 0 ? (
                    <p className="text-xs text-slate-400">{t("groups.noMatches")}</p>
                  ) : (
                    <div className="space-y-1.5">
                      {selectedGroup.stats.leaderboard.map((entry, idx) => (
                        <div
                          key={entry.key}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2.5 text-xs"
                        >
                          <span className="font-semibold text-slate-100">
                            {idx + 1}. {entry.playerName}
                          </span>
                          <div className="flex items-center gap-3 font-mono">
                            <span className="text-amber-300">
                              {entry.wins}/{entry.matchesPlayed}
                            </span>
                            <span className="text-emerald-300">{entry.winRate}%</span>
                            <span className="text-slate-400">ø {entry.avgLore}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Ink Pair Performance */}
                {selectedGroup.stats.inkStats.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      {t("groups.inkPerformance")}
                    </h3>
                    <div className="space-y-1.5">
                      {selectedGroup.stats.inkStats.map((entry) => (
                        <div
                          key={entry.inkKey}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-1.5">
                            {entry.inks.map((ink) => (
                              <span
                                key={ink}
                                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] ${INK_THEMES[ink].badgeClass}`}
                              >
                                {t(`inks.${ink}`)}
                              </span>
                            ))}
                          </div>
                          <span className="font-mono text-slate-200">
                            {entry.wins}/{entry.matchesPlayed} ({entry.winRate}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {/* Deck Performance */}
                {selectedGroup.stats.deckStats && selectedGroup.stats.deckStats.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      <Layers className="h-3.5 w-3.5 text-amber-300" />
                      {t("decks.deckPerformance")}
                    </h3>
                    <div className="space-y-1.5">
                      {selectedGroup.stats.deckStats.map((entry) => (
                        <div
                          key={entry.deckKey}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-[#0b0f17] px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-100">
                              {entry.deckNickname
                                ? `${entry.deckNickname} (${entry.deckName})`
                                : entry.deckName}
                            </span>
                            <div className="flex gap-1">
                              {entry.inks.map((ink) => (
                                <span
                                  key={ink}
                                  className={`h-2 w-2 rounded-full ${INK_THEMES[ink].dotClass}`}
                                />
                              ))}
                            </div>
                          </div>
                          <span className="font-mono text-slate-200">
                            {entry.wins}/{entry.matchesPlayed} ({entry.winRate}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {innerTab === "history" && (
              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {selectedGroup.matches.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-400">{t("groups.noMatches")}</p>
                ) : (
                  selectedGroup.matches.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-white/10 bg-[#0b0f17] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-slate-400">
                            {m.finishedAt.slice(0, 10)} • {m.totalRounds} R •{" "}
                            {formatTimerSeconds(m.durationSeconds)}
                          </span>
                          {m.sessionRoundNumber && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                              {t("decks.sessionRound", { round: m.sessionRoundNumber })}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteMatch(m.id)}
                          aria-label={t("groups.deleteMatch")}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.participants.map((p) => (
                          <span
                            key={p.id}
                            className={`rounded-lg border px-2 py-1 ${
                              p.isWinner
                                ? "border-amber-400/50 bg-amber-500/15 font-bold text-amber-200"
                                : "border-white/10 bg-[#141926] text-slate-300"
                            }`}
                          >
                            {p.playerName}: {p.finalLore}
                            {(p.deckNickname || p.deckName) && (
                              <span className="ml-1.5 text-[10px] font-normal text-slate-400">
                                (
                                {p.deckNickname && p.deckName
                                  ? `${p.deckNickname} • ${p.deckName}`
                                  : (p.deckNickname ?? p.deckName)}
                                )
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
