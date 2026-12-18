import type { ApiSuccess, CloudWorkoutDraft, WorkoutDraftKind } from "@fitplan/contracts";
import { getAccessToken } from "./api";
import { freestyleDraftKey } from "./freestyle";

type DraftStatus = "synced" | "pending" | "conflict";
type DraftState = { revision: number; dirty: boolean; data: unknown | null; generation: number;
  sending: boolean; reading: boolean; verified: boolean; conflict: CloudWorkoutDraft | null; timer?: number };
type DraftCallbacks = { updated: (kind: WorkoutDraftKind) => void;
  conflict: (kind: WorkoutDraftKind, remote: CloudWorkoutDraft) => void;
  status: (kind: WorkoutDraftKind, status: DraftStatus) => void };
const kinds: WorkoutDraftKind[] = ["plan", "freestyle"];
const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

function dataKey(kind: WorkoutDraftKind, userId: string) {
  return kind === "plan" ? `fitplan_workout_draft_v1_${userId}` : freestyleDraftKey(userId);
}
function metaKey(kind: WorkoutDraftKind, userId: string) { return `fitplan_cloud_draft_meta_v1_${kind}_${userId}`; }
function readStorage(key: string): string | null {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function writeStorage(key: string, value: string | null) {
  try { if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value); }
  catch { /* Private browsing may block local storage. */ }
}
function readLocal(kind: WorkoutDraftKind, userId: string): unknown | null {
  try {
    const raw = readStorage(dataKey(kind, userId));
    if (!raw) return null;
    const value = JSON.parse(raw) as { userId?: unknown };
    return value?.userId === userId ? value : null;
  } catch { return null; }
}
function readMeta(kind: WorkoutDraftKind, userId: string): { revision: number; dirty: boolean } | null {
  try {
    const raw = readStorage(metaKey(kind, userId));
    if (!raw) return null;
    const value = JSON.parse(raw) as { revision?: unknown; dirty?: unknown };
    return Number.isInteger(value.revision) && Number(value.revision) >= 0 && typeof value.dirty === "boolean"
      ? { revision: Number(value.revision), dirty: value.dirty } : null;
  } catch { return null; }
}

export class DraftSync {
  private userId: string | null = null;
  private runId = 0;
  private states = new Map<WorkoutDraftKind, DraftState>();
  private callbacks: DraftCallbacks | null = null;

  private saveMeta(kind: WorkoutDraftKind, state: DraftState) {
    if (this.userId) writeStorage(metaKey(kind, this.userId), JSON.stringify({ revision: state.revision, dirty: state.dirty }));
  }
  private notify(kind: WorkoutDraftKind, state: DraftState) {
    this.callbacks?.status(kind, state.conflict ? "conflict" : state.dirty || !state.verified ? "pending" : "synced");
  }
  private onReconnect = () => { for (const kind of kinds) void this.refresh(kind); };
  private onHidden = () => { if (document.hidden) void this.syncNow(); };

  async start(userId: string, callbacks: DraftCallbacks) {
    this.stop();
    this.userId = userId;
    this.callbacks = callbacks;
    const run = this.runId;
    for (const kind of kinds) {
      const data = readLocal(kind, userId);
      const meta = readMeta(kind, userId);
      const state: DraftState = { revision: meta?.revision ?? 0, dirty: meta?.dirty ?? data !== null,
        data, generation: 0, sending: false, reading: false, verified: false, conflict: null };
      this.states.set(kind, state);
      this.notify(kind, state);
    }
    window.addEventListener("online", this.onReconnect);
    window.addEventListener("focus", this.onReconnect);
    document.addEventListener("visibilitychange", this.onHidden);
    await Promise.all(kinds.map((kind) => this.refresh(kind)));
    if (run !== this.runId) return;
  }

  stop() {
    this.runId += 1;
    window.removeEventListener("online", this.onReconnect);
    window.removeEventListener("focus", this.onReconnect);
    document.removeEventListener("visibilitychange", this.onHidden);
    for (const state of this.states.values()) if (state.timer !== undefined) window.clearTimeout(state.timer);
    this.states.clear();
    this.userId = null;
    this.callbacks = null;
  }

  save(kind: WorkoutDraftKind, data: unknown | null) {
    if (!this.userId) return;
    const state = this.states.get(kind);
    if (!state) return;
    state.data = data;
    state.dirty = true;
    state.generation += 1;
    writeStorage(dataKey(kind, this.userId), data === null ? null : JSON.stringify(data));
    this.saveMeta(kind, state);
    this.notify(kind, state);
    this.schedule(kind, 700);
  }

  async syncNow() {
    await Promise.all(kinds.map((kind) => this.flush(kind)));
  }

  clearLocalForDeletedAccount(userId: string) {
    for (const kind of kinds) {
      writeStorage(dataKey(kind, userId), null);
      writeStorage(metaKey(kind, userId), null);
    }
  }

  private schedule(kind: WorkoutDraftKind, delay: number) {
    const state = this.states.get(kind);
    if (!state || state.conflict) return;
    if (state.timer !== undefined) window.clearTimeout(state.timer);
    state.timer = window.setTimeout(() => { state.timer = undefined; void this.flush(kind); }, delay);
  }

  private async request(kind: WorkoutDraftKind, method: "GET" | "PUT", body?: unknown) {
    const token = getAccessToken();
    if (!token) throw new Error("No session");
    const response = await fetch(apiBaseUrl + "/api/v1/drafts/" + kind, {
      method, headers: { Authorization: "Bearer " + token,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(8000)
    });
    const payload = await response.json() as ApiSuccess<CloudWorkoutDraft> & { current?: CloudWorkoutDraft };
    if (response.status === 409 && payload.current) return { conflict: payload.current };
    if (!response.ok) throw new Error("Draft request failed: " + response.status);
    return { draft: payload.data };
  }

  async refresh(kind: WorkoutDraftKind) {
    const state = this.states.get(kind);
    if (!state || state.sending || state.reading || state.conflict || !this.userId) return;
    if (state.dirty) { await this.flush(kind); return; }
    state.reading = true;
    const run = this.runId;
    try {
      const result = await this.request(kind, "GET");
      if (run !== this.runId || !result.draft || !this.userId) return;
      if (state.dirty) { this.schedule(kind, 0); return; }
      const changed = result.draft.revision !== state.revision
        || JSON.stringify(result.draft.data) !== JSON.stringify(state.data);
      state.revision = result.draft.revision;
      state.data = result.draft.data;
      state.verified = true;
      writeStorage(dataKey(kind, this.userId), state.data === null ? null : JSON.stringify(state.data));
      this.saveMeta(kind, state);
      if (changed) this.callbacks?.updated(kind);
      this.notify(kind, state);
    } catch {
      if (run === this.runId) state.timer = window.setTimeout(() => {
        state.timer = undefined;
        void this.refresh(kind);
      }, 10000);
    } finally { state.reading = false; }
  }

  private async flush(kind: WorkoutDraftKind) {
    const state = this.states.get(kind);
    if (!state || !state.dirty || state.sending || state.conflict || !this.userId) return;
    if (state.reading) { this.schedule(kind, 100); return; }
    state.sending = true;
    const run = this.runId;
    const generation = state.generation;
    try {
      const result = await this.request(kind, "PUT", { expectedRevision: state.revision, data: state.data });
      if (run !== this.runId) return;
      if (result.conflict) {
        state.verified = true;
        if (state.generation === generation
          && JSON.stringify(result.conflict.data) === JSON.stringify(state.data)) {
          state.revision = result.conflict.revision;
          state.dirty = false;
          this.saveMeta(kind, state);
        } else {
          state.conflict = result.conflict;
          this.callbacks?.conflict(kind, result.conflict);
        }
      } else if (result.draft) {
        state.revision = result.draft.revision;
        state.verified = true;
        if (state.generation === generation) state.dirty = false;
        this.saveMeta(kind, state);
      }
      this.notify(kind, state);
    } catch { if (run === this.runId) this.schedule(kind, 10000); }
    finally {
      state.sending = false;
      if (run === this.runId && state.dirty && !state.conflict && state.timer === undefined) this.schedule(kind, 0);
    }
  }

  resolve(kind: WorkoutDraftKind, choice: "local" | "cloud") {
    const state = this.states.get(kind);
    if (!state?.conflict || !this.userId) return;
    const remote = state.conflict;
    state.conflict = null;
    state.revision = remote.revision;
    if (choice === "cloud") {
      state.data = remote.data;
      state.dirty = false;
      state.generation += 1;
      writeStorage(dataKey(kind, this.userId), remote.data === null ? null : JSON.stringify(remote.data));
      this.callbacks?.updated(kind);
    } else {
      state.dirty = true;
      this.schedule(kind, 0);
    }
    this.saveMeta(kind, state);
    this.notify(kind, state);
  }
}

export const draftSync = new DraftSync();
