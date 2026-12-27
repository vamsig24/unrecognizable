import { getMeta, setMeta } from "../data/db";
import type { Repo } from "../data/repo";
import { DataFileError, parseDataFile, planImport, serialize } from "./data-file";
import { StorageError, type FileApi } from "./file-api";

/** Tabs of one browser share a working copy, so only one of them at a time may sync it. */
const inTurn = <T>(repo: Repo, work: () => Promise<T>): Promise<T> =>
  navigator.locks ? (navigator.locks.request(`${repo.db.name}-file`, work) as Promise<T>) : work();

/** Brings in the file if it changed since this browser last saw it. */
const readFile = async (repo: Repo, api: FileApi) => {
  const found = await api.read((await getMeta<string>(repo.db, "fileTag")) ?? null);
  if (!found) return;
  const file = parseDataFile(found.text);
  await repo.loadFile(file);
  if (file.edits.length || file.loose.length || file.removed.length) {
    const { plan } = await planImport(repo, [{ ...file, changes: [], completions: [] }]);
    await repo.applyImport(plan, file.removed);
  }
  // Last, so a mistake in the file or a closed tab means it's read again next time.
  await setMeta(repo.db, "fileTag", found.tag);
};

/**
 * Keeps the browser and the data file the same. Reads the file first when `check` is set,
 * then writes anything new. If something else changed the file in between, for example
 * another tab, it reads that in and tries again, so neither side's changes are lost.
 */
export const syncFile = (repo: Repo, api: FileApi, { check }: { check: boolean }) =>
  inTurn(repo, async () => {
    let read = check;
    for (let tries = 0; tries < 8; tries += 1) {
      if (read || !(await getMeta<string>(repo.db, "fileTag"))) await readFile(repo, api);
      const { text, unsaved } = await serialize(repo);
      if (!unsaved.changes.length && !unsaved.completions.length) return;
      const tag = await api.write(text, (await getMeta<string>(repo.db, "fileTag"))!);
      if (tag) {
        await repo.markSaved(unsaved, tag);
        return;
      }
      read = true;
    }
    throw new StorageError("Something else keeps changing the data file, so the app couldn't save. Try again.");
  });

/** Starts over with an empty file, after keeping a copy of the current one. */
export const startOver = (repo: Repo, api: FileApi) =>
  inTurn(repo, async () => {
    await api.backUp("before-start-over");
    const { tag } = (await api.read(null))!;
    await repo.clear();
    const saved = await api.write((await serialize(repo)).text, tag);
    if (saved) await setMeta(repo.db, "fileTag", saved);
  });

export { DataFileError, StorageError };
