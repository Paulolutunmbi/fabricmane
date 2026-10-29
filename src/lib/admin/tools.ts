import { z } from "zod";
import { connectDb } from "../db";
import { Fabric } from "../Fabric";
import { nextFabricId } from "../Counter";
import { formatPrice } from "../price";
import { categoryLabelOf, listCategories, resolveCategory } from "./categories";
import {
  FABRIC_ID,
  MAX_TARGETS,
  PRICE_UNITS,
  applyTargets,
  changeSchema,
  describePatch,
  filterSchema,
  getFabricDoc,
  label,
  planChange,
  priceFields,
  propose,
  resolveMoveTarget,
  revalidateStorefront,
  selectFabrics,
  undoLast,
  type Change,
  type FabricDoc,
  type Filter,
  type Patch,
  type Proposal,
  type Target,
} from "./fabric-ops";
import { createCategory, proposeDeleteCategory, renameCategory } from "./category-ops";
import { AdminLog } from "./models";
import { SITE_KEYS, getAllSiteContent, listLooks, setSiteContent, updateLook } from "./site-ops";

/** The assistant's tools. Each has a zod schema (validated server-side: never trust the model) and a run function. */

export interface Attachment {
  ref: string; // "img1", "img2": how the model refers to an uploaded photo
  url: string;
  publicId: string;
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
  contentHash: string;
  name: string;
}
export interface ToolCtx {
  attachments: Map<string, Attachment>;
}
export interface Card {
  title: string;
  lines?: string[];
  before?: string;
  after?: string;
}
export interface Outcome {
  ok: boolean;
  message: string;
  data?: unknown;
  card?: Card;
  proposal?: Proposal;
}

interface ToolDef<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  schema: S;
  run: (args: z.infer<S>, ctx: ToolCtx) => Promise<Outcome>;
}
const tool = <S extends z.ZodType>(t: ToolDef<S>): ToolDef => t as unknown as ToolDef;

const fail = (message: string): Outcome => ({ ok: false, message });
const idField = z.string().regex(FABRIC_ID, "A fabric ID looks like FB-000123");
const unitField = z.enum(PRICE_UNITS).describe("Price basis: 5yards = for 5 yards, 4yards = for 4 yards, yard = per yard, set = per set");

function summarise(doc: FabricDoc) {
  return {
    id: doc.fabricId,
    name: doc.name || "(no name)",
    category: doc.category || "uncategorised",
    price: formatPrice(doc.price ?? null, doc.priceUnit ?? null),
    shown_on_site: doc.status === "published",
    photos: doc.images?.length ?? 0,
    featured: doc.featured,
  };
}

async function categoryPatch(input: string): Promise<string> {
  const c = input.trim().toLowerCase();
  if (c === "uncategorised" || c === "uncategorized" || c === "none") return "";
  const slug = await resolveCategory(input);
  if (!slug) throw new Error(`There is no category called "${input}". Use list_categories to see them.`);
  return slug;
}

function attachmentImage(a: Attachment) {
  return {
    url: a.url,
    publicId: a.publicId,
    width: a.width,
    height: a.height,
    format: a.format,
    bytes: a.bytes,
    originalFilename: a.name,
    originalPath: `admin-upload/${a.name}`,
    contentHash: a.contentHash,
  };
}

async function photoOwner(hash: string): Promise<string | null> {
  const f = await Fabric.findOne({ "images.contentHash": hash }).select("fabricId").lean();
  return f?.fabricId ?? null;
}

/** Shared by bulk_update and move_fabrics_to_category. One matching fabric is applied directly; several need confirmation. */
async function planBulk(toolName: string, filter: Filter, change: Change): Promise<Outcome> {
  const docs = await selectFabrics(filter);
  if (docs.length > MAX_TARGETS) return fail(`More than ${MAX_TARGETS} fabrics match. Please narrow it down (for example by category).`);
  if (!docs.length) return fail("No fabrics match that.");
  const resolved = change.type === "move_category" ? await resolveMoveTarget(change.category) : null;
  const targets: Target[] = [];
  const skipped = new Map<string, number>();
  const used: FabricDoc[] = [];
  for (const d of docs) {
    const plan = planChange(d, change, resolved);
    if ("skip" in plan) skipped.set(plan.skip, (skipped.get(plan.skip) ?? 0) + 1);
    else {
      targets.push({ fabricId: d.fabricId, patch: plan.patch });
      used.push(d);
    }
  }
  const warnings = [...skipped].map(([why, n]) => `${n} skipped: ${why}`);
  if (!targets.length) return fail(`${docs.length} matched but none can change. ${warnings.join("; ")}`);
  if (change.type === "publish") {
    const unnamed = used.filter((d) => !d.name).length;
    if (unnamed) warnings.push(`${unnamed} of these have no name and will show without one.`);
  }
  const what =
    change.type === "set_price" ? `set price to ${formatPrice(change.amount ?? null, change.priceUnit ?? null)}`
    : change.type === "add_to_price" ? `${(change.amount ?? 0) >= 0 ? "increase" : "reduce"} price by ₦${Math.abs(change.amount ?? 0).toLocaleString("en-NG")}`
    : change.type === "percent_change" ? `change price by ${change.amount}%`
    : change.type === "enquire_for_price" ? "set to Enquire for Price"
    : change.type === "publish" ? "publish"
    : change.type === "unpublish" ? "hide"
    : change.type === "move_category" ? `move to ${await categoryLabelOf(resolved ?? "")}`
    : change.featured ? "feature" : "stop featuring";
  const summary = `${what} for ${targets.length} fabric${targets.length === 1 ? "" : "s"}`;

  if (targets.length === 1) {
    const { logId } = await applyTargets(toolName, `${what}: ${targets[0].fabricId}`, targets);
    const d = await describePatch(used[0], targets[0].patch);
    return { ok: true, message: `Done: ${label(used[0])} (${what}).`, card: { title: `Updated ${targets[0].fabricId}`, before: d.before, after: d.after }, data: { logId } };
  }
  const proposal = await propose({ tool: toolName, summary, targets, docs: used, warnings });
  return {
    ok: true,
    message: `PREVIEW ONLY, NOTHING CHANGED YET. ${summary}. The owner now sees the preview with Confirm and Cancel buttons. Do not say it is done; ask her to confirm.`,
    proposal,
  };
}

export const TOOLS: ToolDef[] = [
  tool({
    name: "search_fabrics",
    description:
      "Find fabrics by words in the name, by fabric ID, or by category. Returns up to 15. Use it before changing a fabric you only know by name. If several look alike, ask the owner which one (show the IDs).",
    schema: z.object({
      query: z.string().max(80).optional().describe("Words in the name, or a fabric ID like FB-000123"),
      category: z.string().max(60).optional().describe('Category name, or "uncategorised"'),
      visibility: z.enum(["published", "hidden", "unnamed"]).optional(),
      hasPrice: z.boolean().optional().describe("true = only fabrics with a price, false = only Enquire for Price ones"),
    }),
    run: async ({ query, category, visibility, hasPrice }) => {
      const f: Filter = { category, visibility, hasPrice };
      if (query) {
        if (FABRIC_ID.test(query.trim().toUpperCase())) f.ids = [query.trim().toUpperCase()];
        else f.nameContains = query;
      }
      const docs = await selectFabrics(f, 16);
      return { ok: true, message: `${Math.min(docs.length, 15)}${docs.length > 15 ? "+" : ""} found`, data: { results: docs.slice(0, 15).map(summarise), more_than_15: docs.length > 15 } };
    },
  }),

  tool({
    name: "get_fabric",
    description: "Full details of one fabric by ID.",
    schema: z.object({ id: idField }),
    run: async ({ id }) => {
      const d = await getFabricDoc(id);
      if (!d) return fail(`${id} does not exist.`);
      return { ok: true, message: "found", data: { ...summarise(d), description: d.description, colours: d.colors } };
    },
  }),

  tool({
    name: "create_fabric",
    description:
      "Create a new fabric from uploaded photos. Needs a name and at least one uploaded photo (imageRefs like img1). Category and price are optional: never invent them. A price needs its basis (priceUnit). The ID is generated automatically.",
    schema: z.object({
      name: z.string().min(1).max(200),
      imageRefs: z.array(z.string()).min(1).max(8).describe('Uploaded photo references such as ["img1"]'),
      category: z.string().max(60).optional(),
      price: z.number().positive().optional(),
      priceUnit: unitField.optional(),
      description: z.string().max(2000).optional(),
      colors: z.array(z.string().max(40)).max(20).optional(),
      featured: z.boolean().optional(),
      publish: z.boolean().optional().describe("Show it on the site now (default true)"),
    }),
    run: async (a, ctx) => {
      const name = a.name.trim();
      if (!name) return fail("The fabric needs a name.");
      const images = [];
      for (const ref of a.imageRefs) {
        const att = ctx.attachments.get(ref);
        if (!att) return fail(`I cannot find the photo "${ref}". Please upload it again.`);
        const owner = await photoOwner(att.contentHash);
        if (owner) return fail(`That photo is already used by ${owner}.`);
        images.push(attachmentImage(att));
      }
      if ((a.price === undefined) !== (a.priceUnit === undefined)) return fail("A price needs its basis (for 5 yards, per yard...) and a basis needs a price. Ask the owner.");
      const category = a.category ? await categoryPatch(a.category) : "";
      await connectDb();
      const fabricId = await nextFabricId();
      const price = a.price !== undefined && a.priceUnit ? priceFields(Math.round(a.price), a.priceUnit) : { price: null, priceUnit: null, priceSort: null };
      try {
        await Fabric.create({
          fabricId,
          type: "fabric",
          name,
          description: a.description?.trim() ?? "",
          category,
          colors: a.colors ?? [],
          ...price,
          images,
          featured: a.featured ?? false,
          status: a.publish === false ? "draft" : "published",
          sourceFolder: "admin-assistant",
        });
      } catch (err) {
        if ((err as { code?: number }).code === 11000) return fail("That photo is already used by another fabric.");
        throw err;
      }
      const summary = `created ${fabricId} "${name}"`;
      await AdminLog.create({ tool: "create_fabric", summary, kind: "fabric", affectedIds: [fabricId], before: { [fabricId]: null }, after: { [fabricId]: { name, category } } });
      revalidateStorefront();
      const priceText = formatPrice((price.price as number | null) ?? null, (price.priceUnit as string | null) ?? null);
      return {
        ok: true,
        message: `Done: ${fabricId} created: ${name}, ${category ? await categoryLabelOf(category) : "uncategorised"}, ${priceText}, ${a.publish === false ? "hidden" : "live on the site"}.`,
        card: { title: `Created ${fabricId}`, lines: [name, category ? await categoryLabelOf(category) : "Uncategorised", priceText, a.publish === false ? "Hidden" : "Live on the site"] },
        data: { id: fabricId },
      };
    },
  }),

  tool({
    name: "update_fabric",
    description:
      "Change ONE fabric by ID: rename, price (with basis), category, description, colours, featured, or show/hide. Applies immediately. For several fabrics use bulk_update instead.",
    schema: z.object({
      id: idField,
      name: z.string().min(1).max(200).optional(),
      price: z.number().positive().optional().describe("New price in naira"),
      priceUnit: unitField.optional(),
      enquireForPrice: z.boolean().optional().describe("true = remove the price (shows Enquire for Price)"),
      category: z.string().max(60).optional().describe('Category name, or "uncategorised"'),
      description: z.string().max(2000).optional(),
      colors: z.array(z.string().max(40)).max(20).optional(),
      featured: z.boolean().optional(),
      published: z.boolean().optional().describe("true = show on the site, false = hide"),
    }),
    run: async (a) => {
      const doc = await getFabricDoc(a.id);
      if (!doc) return fail(`${a.id} does not exist.`);
      const patch: Patch = {};
      if (a.name !== undefined) {
        if (!a.name.trim()) return fail("The name cannot be empty.");
        patch.name = a.name.trim();
      }
      if (a.enquireForPrice && (a.price !== undefined || a.priceUnit !== undefined)) return fail("Choose either a price or Enquire for Price, not both.");
      if (a.enquireForPrice) Object.assign(patch, { price: null, priceUnit: null, priceSort: null });
      else if (a.price !== undefined) {
        const unit = a.priceUnit ?? (doc.priceUnit as (typeof PRICE_UNITS)[number] | null);
        if (!unit) return fail("What is the price for: 5 yards, 4 yards, per yard or per set? Please ask the owner.");
        Object.assign(patch, priceFields(Math.round(a.price), unit));
      } else if (a.priceUnit !== undefined) {
        if (doc.price == null) return fail("This fabric has no price yet. Give the price together with its basis.");
        Object.assign(patch, priceFields(doc.price, a.priceUnit));
      }
      if (a.category !== undefined) patch.category = await categoryPatch(a.category);
      if (a.description !== undefined) patch.description = a.description.trim();
      if (a.colors !== undefined) patch.colors = a.colors.map((c) => c.trim()).filter(Boolean);
      if (a.featured !== undefined) patch.featured = a.featured;
      if (a.published !== undefined) {
        if (a.published && !doc.images?.length) return fail("It has no photo, so it cannot be shown.");
        patch.status = a.published ? "published" : "draft";
      }
      if (!Object.keys(patch).length) return fail("Nothing to change.");
      const { before, after } = await describePatch(doc, patch);
      await applyTargets("update_fabric", `${a.id}: ${before} → ${after}`, [{ fabricId: a.id, patch }]);
      const warn = a.published && !(patch.name ?? doc.name) ? " Note: it has no name yet." : "";
      return { ok: true, message: `Done: ${label({ fabricId: a.id, name: (patch.name as string) ?? doc.name })}: ${before} → ${after}.${warn}`, card: { title: `Updated ${a.id}`, before, after } };
    },
  }),

  tool({
    name: "bulk_update",
    description:
      "Change many fabrics at once: a whole category, everything matching a name, or a list of IDs. change.type: set_price (amount + priceUnit), add_to_price (amount, naira, negative reduces), percent_change (amount = percent), enquire_for_price, publish, unpublish, move_category, set_featured. Shows a preview first and waits for the owner's confirmation; you cannot confirm it yourself.",
    schema: z.object({ filter: filterSchema, change: changeSchema }),
    run: ({ filter, change }) => planBulk("bulk_update", filter, change),
  }),

  tool({
    name: "move_fabrics_to_category",
    description: 'Move fabrics (by IDs or a filter) into a category, or "uncategorised". One fabric is moved immediately; several show a preview first.',
    schema: z.object({ filter: filterSchema, category: z.string().max(60) }),
    run: ({ filter, category }) => planBulk("move_fabrics_to_category", filter, { type: "move_category", category }),
  }),

  tool({
    name: "delete_fabric",
    description: "Remove fabrics from the site (soft delete: hidden and flagged, never permanently erased; the ID is never reused). ALWAYS shows a preview and needs the owner's confirmation.",
    schema: z.object({ ids: z.array(idField).min(1).max(50) }),
    run: async ({ ids }) => {
      const docs = await selectFabrics({ ids });
      if (!docs.length) return fail("None of those fabrics exist.");
      const deletedAt = new Date();
      const targets = docs.map((d) => ({ fabricId: d.fabricId, patch: { status: "archived", deletedAt } as Patch }));
      const proposal = await propose({ tool: "delete_fabric", summary: `remove ${docs.length} fabric${docs.length === 1 ? "" : "s"} from the site`, targets, docs, warnings: [] });
      return { ok: true, message: "PREVIEW ONLY, NOTHING REMOVED YET. The owner sees Confirm and Cancel buttons. Do not say it is done; ask her to confirm.", proposal };
    },
  }),

  tool({
    name: "add_image",
    description: "Add an uploaded photo (imageRef like img1) to an existing fabric.",
    schema: z.object({ id: idField, imageRef: z.string() }),
    run: async ({ id, imageRef }, ctx) => {
      const doc = await getFabricDoc(id);
      if (!doc) return fail(`${id} does not exist.`);
      const att = ctx.attachments.get(imageRef);
      if (!att) return fail(`I cannot find the photo "${imageRef}". Please upload it again.`);
      const owner = await photoOwner(att.contentHash);
      if (owner) return fail(`That photo is already used by ${owner}.`);
      const images = [...(doc.images ?? []), attachmentImage(att)];
      await applyTargets("add_image", `photo added to ${id}`, [{ fabricId: id, patch: { images } }]);
      return { ok: true, message: `Done: photo added to ${id} (now ${images.length}).`, card: { title: `Photo added to ${id}`, lines: [`${images.length} photo(s) now`] } };
    },
  }),

  tool({
    name: "set_cover_image",
    description: "Make one of a fabric's photos the first (cover) photo. position is 1-based.",
    schema: z.object({ id: idField, position: z.number().int().min(1).max(20) }),
    run: async ({ id, position }) => {
      const doc = await getFabricDoc(id);
      if (!doc) return fail(`${id} does not exist.`);
      const imgs = [...(doc.images ?? [])];
      if (position > imgs.length) return fail(`${id} only has ${imgs.length} photo(s).`);
      if (position === 1) return fail("That photo is already the cover.");
      const [chosen] = imgs.splice(position - 1, 1);
      await applyTargets("set_cover_image", `cover photo changed on ${id}`, [{ fabricId: id, patch: { images: [chosen, ...imgs] } }]);
      return { ok: true, message: `Done: photo ${position} is now the cover of ${id}.`, card: { title: `Cover changed on ${id}` } };
    },
  }),

  tool({
    name: "remove_image",
    description: "Remove one photo from a fabric (position is 1-based). Needs the owner's confirmation. A shown fabric must keep at least one photo.",
    schema: z.object({ id: idField, position: z.number().int().min(1).max(20) }),
    run: async ({ id, position }) => {
      const doc = await getFabricDoc(id);
      if (!doc) return fail(`${id} does not exist.`);
      const imgs = [...(doc.images ?? [])];
      if (position > imgs.length) return fail(`${id} only has ${imgs.length} photo(s).`);
      if (imgs.length === 1 && doc.status === "published") return fail("That is its only photo. Hide the fabric first, or add another photo before removing this one.");
      imgs.splice(position - 1, 1);
      const proposal = await propose({ tool: "remove_image", summary: `remove photo ${position} from ${id}`, targets: [{ fabricId: id, patch: { images: imgs } }], docs: [doc] });
      return { ok: true, message: "PREVIEW ONLY, NOTHING REMOVED YET. The owner sees Confirm and Cancel buttons. Do not say it is done.", proposal };
    },
  }),

  tool({
    name: "list_categories",
    description: "All categories with how many fabrics each has, plus how many are uncategorised.",
    schema: z.object({}),
    run: async () => {
      const r = await listCategories();
      return { ok: true, message: `${r.categories.length} categories`, data: { categories: r.categories.map((c) => ({ name: c.label, count: c.count })), uncategorised: r.uncategorised } };
    },
  }),

  tool({
    name: "create_category",
    description:
      "Create a new category (a material or fabric type) for the Fabrics section. It appears on the site once it has fabrics in it. Its web address is generated from the name and never changes afterwards.",
    schema: z.object({ name: z.string().min(1).max(40) }),
    run: async ({ name }) => {
      const c = await createCategory(name);
      return {
        ok: true,
        message: `Done: category "${c.label}" created. It will show on the site once it has fabrics; move some in with move_fabrics_to_category.`,
        card: { title: "Category created", lines: [c.label] },
      };
    },
  }),

  tool({
    name: "rename_category",
    description: "Rename a category. Only the display name changes: its web address (and every existing link) stays the same. Applies immediately.",
    schema: z.object({ category: z.string().max(60), newName: z.string().min(1).max(40) }),
    run: async ({ category, newName }) => {
      const r = await renameCategory(category, newName);
      return {
        ok: true,
        message: `Done: "${r.from}" is now called "${r.to}" (link /fabrics/${r.slug} unchanged).`,
        card: { title: "Category renamed", before: r.from, after: r.to },
      };
    },
  }),

  tool({
    name: "delete_category",
    description:
      "Delete an EMPTY category. Refused while any fabric (even hidden) is still in it or a home slide links to it: move them first. Shows a preview and needs the owner's confirmation.",
    schema: z.object({ category: z.string().max(60) }),
    run: async ({ category }) => {
      const proposal = await proposeDeleteCategory(category);
      return { ok: true, message: "PREVIEW ONLY, NOTHING DELETED YET. The owner sees Confirm and Cancel buttons. Do not say it is done; ask her to confirm.", proposal };
    },
  }),

  tool({
    name: "get_site_content",
    description: "Current editable site content (announcement text, social links) and the home page slides.",
    schema: z.object({}),
    run: async () => ({
      ok: true,
      message: "ok",
      data: { content: await getAllSiteContent(), editable_keys: Object.fromEntries(Object.entries(SITE_KEYS).map(([k, v]) => [k, v.label])), home_slides: await listLooks() },
    }),
  }),

  tool({
    name: "update_site_content",
    description: `Edit site text or links. Keys: ${Object.keys(SITE_KEYS).join(", ")}. Empty value clears it. Applies immediately.`,
    schema: z.object({ key: z.enum(Object.keys(SITE_KEYS) as [string, ...string[]]), value: z.string().max(400) }),
    run: async ({ key, value }) => {
      const { summary } = await setSiteContent(key, value);
      return { ok: true, message: `Done: ${summary}.`, card: { title: "Site updated", lines: [summary] } };
    },
  }),

  tool({
    name: "update_look",
    description: "Edit one home page hero slide by its position (1 = first): caption, button text, show/hide, or where it links (a fabric ID or a category, not both).",
    schema: z.object({
      position: z.number().int().min(1).max(20),
      caption: z.string().max(100).optional(),
      ctaLabel: z.string().max(40).optional(),
      published: z.boolean().optional(),
      linkToFabricId: idField.optional(),
      linkToCategory: z.string().max(60).optional(),
    }),
    run: async (a) => {
      const { summary } = await updateLook(a);
      return { ok: true, message: `Done: ${summary}.`, card: { title: "Home slide updated", lines: [summary] } };
    },
  }),

  tool({
    name: "undo_last_change",
    description: "Undo the most recent change (restores the saved previous state). Only the latest one can be undone at a time.",
    schema: z.object({}),
    run: async () => {
      const r = await undoLast();
      return { ok: r.ok, message: r.message, card: r.ok ? { title: "Undone", lines: [r.message] } : undefined };
    },
  }),
];

export const TOOL_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

/** Tool definitions in the shape Groq expects. */
export function groqTools() {
  return TOOLS.map((t) => {
    const { $schema, ...parameters } = z.toJSONSchema(t.schema, { io: "input", unrepresentable: "any" }) as Record<string, unknown>;
    void $schema;
    return { type: "function" as const, function: { name: t.name, description: t.description, parameters } };
  });
}

/** Validates the model's arguments with zod, then runs the tool. Any error becomes a plain-English failure for the model. */
export async function runTool(name: string, rawArgs: string, ctx: ToolCtx): Promise<Outcome> {
  const t = TOOL_BY_NAME.get(name);
  if (!t) return fail(`There is no tool called ${name}.`);
  let json: unknown;
  try {
    json = rawArgs.trim() ? JSON.parse(rawArgs) : {};
  } catch {
    return fail("The tool arguments were not valid JSON.");
  }
  const parsed = t.schema.safeParse(json);
  if (!parsed.success) return fail(`Invalid arguments: ${parsed.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`);
  try {
    return await t.run(parsed.data, ctx);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Something went wrong.";
    console.error(`admin tool ${name} failed:`, err instanceof Error ? err.name : "error");
    return fail(message);
  }
}
