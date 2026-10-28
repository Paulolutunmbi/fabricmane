import { Suspense } from "react";
import { connection } from "next/server";
import { attempt } from "@/lib/attempt";
import { getDiscoverFabrics } from "@/lib/fabrics";
import { ErrorState } from "./ErrorState";
import { FabricCard } from "./FabricCard";
import { RowSkeleton } from "./Skeletons";
import { ScrollRow } from "./ScrollRow";

const ROW_SIZES = "(min-width: 640px) 220px, 44vw";

/** Random published fabrics, different on every page load (hence connection() and the Suspense boundary). */
async function DiscoverRow() {
  await connection();
  const fabrics = await attempt(() => getDiscoverFabrics(8));
  if (!fabrics) return <ErrorState compact title="We could not load Discover just now" />;
  if (!fabrics.length) return null;
  return (
    <ScrollRow label="Discover fabrics">
      {fabrics.map((f) => (
        <div key={f.fabricId} className="w-[44vw] max-w-[220px] sm:w-[220px]">
          <FabricCard fabric={f} sizes={ROW_SIZES} />
        </div>
      ))}
    </ScrollRow>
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
