"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="wrap py-24 text-center">
      <h1 className="text-4xl sm:text-5xl">Something went wrong</h1>
      <p className="mx-auto mt-3 max-w-md text-muted">Please try again in a moment.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-8 rounded-full bg-brand px-7 py-3 font-bold text-white transition-colors hover:bg-brand-dark"
      >
        Try again
      </button>
    </div>
  );
}
