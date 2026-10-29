import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { getAnnouncement } from "@/lib/site-content";

async function Announcement() {
  const text = await getAnnouncement();
  if (!text) return null;
  return <p className="bg-ink px-4 py-2 text-center text-sm font-medium text-white">{text}</p>;
}

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to content
      </a>
      <Announcement />
      <Header />
      <main id="main" className="flex-1">
        {children}
      </main>
      <Footer />
    </>
  );
}
