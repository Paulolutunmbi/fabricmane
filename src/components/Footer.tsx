import Link from "next/link";
import { contactLink, SOCIAL } from "@/lib/whatsapp";

export function Footer() {
  const whatsapp = contactLink();
  return (
    <footer className="mt-20 border-t border-line">
      <div className="wrap flex flex-col gap-6 py-10 text-sm sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-lg font-extrabold tracking-tight">The Fabric Mane</p>
          <p className="mt-1 text-muted">Enquiries are answered on WhatsApp.</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/fabrics" className="transition-colors hover:text-brand">Fabrics</Link>
          <Link href="/#testimonials" className="transition-colors hover:text-brand">Testimonials</Link>
          {whatsapp && (
            <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-brand">WhatsApp</a>
          )}
          <a href={SOCIAL.instagram} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-brand">Instagram {SOCIAL.handle}</a>
          <a href={SOCIAL.threads} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-brand">Threads {SOCIAL.handle}</a>
        </nav>
      </div>
    </footer>
  );
}
