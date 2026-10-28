import type { Metadata } from "next";
import { CategoryChips } from "@/components/CategoryChips";
import { DiscoverSection } from "@/components/Discover";
import { FabricGrid } from "@/components/FabricGrid";
import { getFabricPage } from "@/lib/fabrics";

export const metadata: Metadata = { title: "All fabrics" };

export default async function AllFabricsPage() {
  const first = await getFabricPage(null, 1);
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
        <FabricGrid initial={first.items} hasMore={first.hasMore} priorityCount={4} />
      </div>
      <DiscoverSection />
    </>
  );
}
