import Dexie, { type Table } from "dexie";
import type { Account, Snapshot, SnapshotMember, AppSettings } from "@domain/types";

export interface SettingsRow {
  key: "singleton";
  value: AppSettings;
  updatedAt: number;
}

export class CircleDropDB extends Dexie {
  accounts!: Table<Account, string>;
  snapshots!: Table<Snapshot, string>;
  snapshotMembers!: Table<SnapshotMember, [string, string, string]>;
  settings!: Table<SettingsRow, string>;

  constructor(name: string = "circledrop") {
    super(name);
    // Schema v1
    this.version(1).stores({
      accounts: "key, username, lastSeenAt",
      snapshots:
        "id, accountKey, status, createdAt, [accountKey+createdAt], [accountKey+status]",
      snapshotMembers:
        "[snapshotId+relation+username], snapshotId, username, [snapshotId+relation]",
      settings: "key",
    });
  }
}

let _db: CircleDropDB | null = null;

/**
 * Lazily return the singleton DB instance.
 *
 * In content-script context there is no `indexedDB` shim by default in
 * Chrome (Chrome ships one). In unit tests we swap to a fake-indexeddb
 * via `setDbFactory`.
 */
export function getDb(): CircleDropDB {
  if (!_db) {
    _db = new CircleDropDB();
  }
  return _db;
}

/** Test-only: replace the DB factory (e.g. with fake-indexeddb). */
export function setDbFactory(factory: () => CircleDropDB): void {
  _db = factory();
}

export function resetDbForTests(): void {
  _db = null;
}
