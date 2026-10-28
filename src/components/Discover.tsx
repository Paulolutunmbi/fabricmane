import { Suspense } from "react";
import { connection } from "next/server";
import { getDiscoverFabrics } from "@/lib/fabrics";
import { FabricCard } from "./FabricCard";
import { RowSkeleton } from "./Skeletons";

const ROW_SIZES = "(min-width: 640px) 220px, 44vw";

/** Random published fabrics, different on every page load (hence connection() and the Suspense boundary). */
async function DiscoverRow() {
  await connection();
  const fabrics = await getDiscoverFabrics(8);
  if (!fabrics.length) return null;
  return (
    <div className="snap-row">
      {fabrics.map((f) => (
        <div key={f.fabricId} className="w-[44vw] max-w-[220px] sm:w-[220px]">
          <FabricCard fabric={f} sizes={ROW_SIZES} />
        </div>
      ))}
    </div>
  );
}

export function DiscoverSection() {
  return (
    <section aria-labelledby="discover-heading" className="wrap mt-16">
      <h2 id="discover-heading" className="mb-5 text-2xl sm:text-3xl">
        Discover
      </h2>
      <Suspense fallback={<RowSkeleton />}>
        <DiscoverRow />
      </Suspense>
    </section>
  );
}
