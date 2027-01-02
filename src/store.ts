import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { CascadeError } from "./errors.js";

/** What the SDK was about to send, written down before it is sent. */
export interface Intent {
  /** `fund-<planId>` or `claim-<planId>-<recipient>`. */
  key: string;
  kind: "fund" | "claim";
  planId: string;
  recipient?: string;
  /** `planFingerprint` of the signed plan. Funding only. */
  fingerprint?: string;
  status: "pending" | "confirmed";
  /** Number of transactions signed for this intent. */
  attempts: number;
  /** Hash of the latest signed transaction. Known before it is sent. */
  hash?: string;
  /** Unix seconds after which the latest transaction can no longer be included. */
  expiresAt?: number;
}

export interface IntentStore {
  get(key: string): Promise<Intent | null>;
  /** Must be durable when the promise resolves: the transaction is sent right after. */
  put(intent: Intent): Promise<void>;
}

/** Keeps intents in memory. For tests and for callers that do not need to survive a restart. */
export class MemoryIntentStore implements IntentStore {
  private readonly intents = new Map<string, Intent>();
  async get(key: string): Promise<Intent | null> {
    const found = this.intents.get(key);
    return found ? { ...found } : null;
  }
  async put(intent: Intent): Promise<void> {
    this.intents.set(intent.key, { ...intent });
  }
}

/**
 * One JSON file per intent in a directory. A write goes to a temporary file that is
 * flushed and renamed, so a crash leaves the old record or the new one, never half of one.
 * Use one directory per process: there is no locking between processes.
 */
export class FileIntentStore implements IntentStore {
  constructor(private readonly directory: string) {}

  private path(key: string): string {
    if (!/^[A-Za-z0-9-]{1,200}$/.test(key)) {
      throw new CascadeError("STORE_ERROR", `Invalid intent key: ${key}`);
    }
    return join(this.directory, `${key}.json`);
  }

  async get(key: string): Promise<Intent | null> {
    const path = this.path(key);
    let text: string;
    try {
      text = await readFile(path, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
    let value: Partial<Intent> | null;
    try {
      value = JSON.parse(text) as Partial<Intent> | null;
    } catch {
      value = null;
    }
    const valid =
      value !== null &&
      typeof value === "object" &&
      value.key === key &&
      (value.status === "pending" || value.status === "confirmed") &&
      typeof value.attempts === "number";
    // Guessing here could send a second transaction, so stop and let a person look.
    if (!valid) throw new CascadeError("STORE_ERROR", `${path} is not a readable intent record`);
    return value as Intent;
  }

  async put(intent: Intent): Promise<void> {
    const path = this.path(intent.key);
    await mkdir(this.directory, { recursive: true });
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      const file = await open(temporary, "wx", 0o600);
      try {
        await file.writeFile(`${JSON.stringify(intent, null, 2)}\n`);
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, path);
      await this.syncDirectory();
    } catch (e) {
      await rm(temporary, { force: true });
      throw e;
    }
  }

  /** Flush the rename itself. Windows cannot open a directory for this, so it is skipped there. */
  private async syncDirectory(): Promise<void> {
    if (process.platform === "win32") return;
    const directory = await open(this.directory, "r");
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  }
}
