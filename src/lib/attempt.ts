import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

/**
 * Runs a data load and returns undefined instead of throwing when it fails (database down, timeout), so one
 * failed query shows a friendly error state in its own section and does not break the whole page.
 *  - Next's own control-flow errors (notFound, redirect, prerender bail-outs) are re-thrown untouched.
 *  - A failure is never cached: "use cache" functions do not store thrown errors, and on failure we call
 *    connection() so the error state is only ever rendered at request time, never baked into a prerendered page.
 *  - Returns undefined (not null) on failure because loaders such as getFabric use null for "not found".
 */
export async function attempt<T>(load: () => Promise<T>): Promise<T | undefined> {
  try {
    return await load();
  } catch (err) {
    unstable_rethrow(err);
    console.error("Data load failed:", err instanceof Error ? err.name : "error");
    await connection();
    return undefined;
  }
}
