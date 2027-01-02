import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FileIntentStore, MemoryIntentStore, type Intent } from "../src/index.js";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "cascade-intents-"));
});
afterEach(() => rm(directory, { recursive: true, force: true }));

const intent: Intent = { key: "fund-ab12", kind: "fund", planId: "ab12", status: "pending", attempts: 1, hash: "ff", expiresAt: 5 };

describe("FileIntentStore", () => {
  it("is read back by a new store on the same directory", async () => {
    await new FileIntentStore(join(directory, "nested")).put(intent);
    const reopened = new FileIntentStore(join(directory, "nested"));
    expect(await reopened.get(intent.key)).toEqual(intent);
    expect(await reopened.get("fund-other")).toBeNull();
  });

  it("replaces a record without leaving temporary files", async () => {
    const store = new FileIntentStore(directory);
    await store.put(intent);
    await store.put({ ...intent, status: "confirmed" });
    expect(await readdir(directory)).toEqual(["fund-ab12.json"]);
    expect(JSON.parse(await readFile(join(directory, "fund-ab12.json"), "utf8"))).toMatchObject({ status: "confirmed" });
  });

  it("stops on a damaged record instead of treating it as missing", async () => {
    const store = new FileIntentStore(directory);
    for (const text of ["", "{", "null", '{"key":"fund-other","status":"pending","attempts":0}']) {
      await writeFile(join(directory, "fund-ab12.json"), text);
      await expect(store.get(intent.key)).rejects.toMatchObject({ code: "STORE_ERROR" });
    }
  });

  it("rejects a key that could leave the directory", async () => {
    await expect(new FileIntentStore(directory).get("../secret")).rejects.toMatchObject({ code: "STORE_ERROR" });
  });
});

describe("MemoryIntentStore", () => {
  it("returns copies, so callers cannot change a stored record", async () => {
    const store = new MemoryIntentStore();
    await store.put(intent);
    (await store.get(intent.key))!.attempts = 99;
    expect((await store.get(intent.key))!.attempts).toBe(1);
  });
});
