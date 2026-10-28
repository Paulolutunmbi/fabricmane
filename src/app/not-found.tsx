import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap py-24 text-center">
      <h1 className="text-4xl sm:text-5xl">We could not find that page</h1>
      <p className="mx-auto mt-3 max-w-md text-muted">The fabric may have been removed, or the link may be wrong.</p>
      <Link href="/fabrics/all" className="mt-8 inline-block rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark">
        Browse fabrics
      </Link>
    </div>
  );
}
