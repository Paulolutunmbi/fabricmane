/**
 * READ-ONLY look at a Drive folder full of Week folders (the 2026 history folder). Changes nothing anywhere.
 *   npx tsx scripts/inspect-drive.ts
 *   npx tsx scripts/inspect-drive.ts --start 48 --tree 40 --folder <folderId>
 * Uses DRIVE_BOOTSTRAP_FOLDER_ID from .env.local (NOT DRIVE_ROOT_FOLDER_ID, which belongs to the weekly sync).
 * Prints the report and also saves it to reports/inspect-drive.txt.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { requireEnv } from "./lib/config";
import { FOLDER_MIME, getFileInfo, listChildrenOfMany } from "./lib/drive";
import { analyseTree, type TreeNode } from "./lib/driveTree";

const argv = process.argv.slice(2);
const flag = (name: string) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};

async function main(): Promise<void> {
  const env = requireEnv(["GOOGLE_SERVICE_ACCOUNT_JSON"]);
  const rootId = (flag("--folder") ?? process.env.DRIVE_BOOTSTRAP_FOLDER_ID ?? "").trim();
  if (!rootId) throw new Error("Set DRIVE_BOOTSTRAP_FOLDER_ID in .env.local (or pass --folder <id>)");
  void env;

  const info = await getFileInfo(rootId);
  if (info.mimeType !== FOLDER_MIME) throw new Error(`"${info.name}" is not a folder`);
  console.error(`Reading "${info.name}" ...`);

  const nodes = new Map<string, TreeNode>();
  nodes.set(rootId, { id: rootId, name: info.name, mimeType: FOLDER_MIME, parent: "", size: 0, kids: [] });
  let frontier = [rootId];
  for (let depth = 0; frontier.length > 0 && depth < 8; depth++) {
    const files = await listChildrenOfMany(frontier);
    const wanted = new Set(frontier);
    const next: string[] = [];
    for (const f of files) {
      const parent = f.parents?.find((id) => wanted.has(id)) ?? "";
      const holder = nodes.get(parent);
      if (!holder || nodes.has(f.id)) continue;
      nodes.set(f.id, { id: f.id, name: f.name, mimeType: f.mimeType, parent, size: Number(f.size ?? 0), kids: [] });
      holder.kids.push(f.id);
      if (f.mimeType === FOLDER_MIME) next.push(f.id);
    }
    console.error(`  level ${depth + 1}: ${files.length} item(s)`);
    frontier = next;
  }

  const lines = analyseTree(nodes, rootId, {
    start: Number(flag("--start") ?? 48),
    wanted: Number(flag("--weeks") ?? 20),
    treeWeek: flag("--tree") ? Number(flag("--tree")) : undefined,
  });
  const text = lines.join("\n");
  mkdirSync("reports", { recursive: true });
  writeFileSync("reports/inspect-drive.txt", text + "\n");
  console.log("\n" + text);
  console.error("\nSaved to reports/inspect-drive.txt (nothing was changed in Drive, Cloudinary or MongoDB).");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
