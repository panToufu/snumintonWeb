import type { ClubApplication } from "./club-types";

type RosterSnapshot = {
  eventId: string | null;
  rows: ClubApplication[];
  status: "idle" | "loading" | "loaded" | "error";
  error: string | null;
  pending: ReadonlySet<string>;
};

type Loader = (eventId: string) => Promise<ClubApplication[]>;

// Keep confirmed rows separate from pending edits, so one failed save cannot
// undo another person's successful attendance or payment update.
export class ApplicationRoster {
  private rows: ClubApplication[] = [];
  private edits = new Map<string, Partial<ClubApplication>>();
  private listeners = new Set<() => void>();
  private request = 0;
  private revision = 0;
  private snapshot: RosterSnapshot = { eventId: null, rows: [], status: "idle", error: null, pending: new Set() };

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish(change: Partial<RosterSnapshot> = {}) {
    this.snapshot = {
      ...this.snapshot,
      ...change,
      rows: this.rows.map((row) => ({ ...row, ...this.edits.get(row.id) })),
      pending: new Set(this.edits.keys()),
    };
    this.listeners.forEach((listener) => listener());
  }

  async load(eventId: string, loader: Loader) {
    const request = ++this.request;
    this.rows = [];
    this.publish({ eventId, status: "loading", error: null });
    // A save finishing during a read invalidates that read's snapshot. Retry
    // only this selected event, never an event the user has left.
    while (request === this.request) {
      const revision = this.revision;
      try {
        const rows = await loader(eventId);
        if (request !== this.request) return;
        if (revision !== this.revision) continue;
        this.rows = rows;
        this.publish({ status: "loaded" });
        return;
      } catch (error) {
        if (request !== this.request) return;
        this.publish({ status: "error", error: error instanceof Error ? error.message : "명단을 불러오지 못했습니다." });
        return;
      }
    }
  }

  async update(id: string, patch: Partial<ClubApplication>, save: () => Promise<ClubApplication>) {
    if (this.edits.has(id) || !this.rows.some((row) => row.id === id)) return false;
    this.edits.set(id, patch);
    this.publish();
    try {
      const saved = await save();
      this.rows = this.rows.map((row) => row.id === id ? saved : row);
      this.revision++;
      return true;
    } finally {
      this.edits.delete(id);
      this.publish();
    }
  }

  async remove(id: string, save: () => Promise<unknown>) {
    if (this.edits.has(id)) return false;
    this.edits.set(id, {});
    this.publish();
    try {
      await save();
      this.rows = this.rows.filter((row) => row.id !== id);
      this.revision++;
      return true;
    } finally {
      this.edits.delete(id);
      this.publish();
    }
  }
}

export function withApplicationQueue(rows: ClubApplication[], capacity: number) {
  let spot = 0;
  return rows.map((row) => {
    if (row.user_type !== "ob") spot++;
    return { ...row, waitlisted: row.user_type !== "ob" && spot > capacity, queueNumber: spot };
  });
}
