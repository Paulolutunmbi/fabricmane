export default function OfflinePage() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <h1 className="text-3xl">You are offline</h1>
      <p className="mt-3 text-muted">The Fabric Mane admin needs an internet connection to work. Check your connection, then try again.</p>
      {/* a plain link on purpose: a full reload is what we want when coming back online */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="mt-8 rounded-full bg-brand px-7 py-3 font-bold text-white">
        Try again
      </a>
    </div>
  );
}
