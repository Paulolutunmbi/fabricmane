import type { Metadata } from "next";
import { CategoryChips } from "@/components/CategoryChips";
import { DiscoverSection } from "@/components/Discover";
import { ErrorState } from "@/components/ErrorState";
import { FabricGrid } from "@/components/FabricGrid";
import { attempt } from "@/lib/attempt";
import { getFabricPage } from "@/lib/fabrics";

export const metadata: Metadata = { title: "All fabrics" };

export default async function AllFabricsPage() {
  const first = await attempt(() => getFabricPage(null, 1));
  return (
    <>
      <div className="wrap pt-8 sm:pt-12">
        <h1 className="text-4xl sm:text-5xl">All fabrics</h1>
        <p className="mt-2 text-muted">Every fabric we have listed, including those not yet sorted into a type.</p>
        <div className="mt-6">
          <CategoryChips active="all" />
        </div>
      </div>
      <div className="wrap mt-8">
        {first ? <FabricGrid initial={first.items} hasMore={first.hasMore} eagerCount={4} /> : <ErrorState title="We could not load the fabrics just now" />}
      </div>
      <DiscoverSection />
    </>
  );
}
