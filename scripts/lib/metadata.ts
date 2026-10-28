import { readFile } from "node:fs/promises";

export interface FabricMeta {
  status: "ready" | "needs-review";
  fabric: string | null;
  price: number | null;
  priceUnit: string | null;
}

interface MetadataFile {
  excludedHashes?: string[];
  byHash?: Record<string, FabricMeta>;
}

/** Names/prices per image hash, made by parse-fabric-names.js. `excluded` = customer photos (not fabrics). */
export async function loadMetadata(file: string): Promise<{ excluded: Set<string>; byHash: Record<string, FabricMeta> }> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    throw new Error(
      `Cannot read ${file}. Run  node parse-fabric-names.js "<staging folder>"  first, or pass --metadata <path>.`
    );
  }
  const data = JSON.parse(raw) as MetadataFile;
  return { excluded: new Set(data.excludedHashes ?? []), byHash: data.byHash ?? {} };
}

/** A price is saved together with its basis ("5yards", "yard", "set", ...). No price => both null ("Enquire for Price"). */
export function priceFrom(meta: FabricMeta | undefined): { price: number | null; priceUnit: string | null } {
  if (!meta || meta.price == null) return { price: null, priceUnit: null };
  return { price: meta.price, priceUnit: meta.priceUnit ?? null };
}
