import Link from "next/link";
import { SocialLinks } from "./SocialLinks";
import { GiftFooterLink } from "./gift/GiftLinks";

export function Footer() {
  return (
    <footer className="mt-20 border-t border-line">
      <div className="wrap flex flex-col gap-6 py-10 text-sm sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-lg font-extrabold tracking-tight">The Fabric Mane</p>
          <p className="mt-1 text-muted">Enquiries are answered on WhatsApp.</p>
          <SocialLinks className="mt-4" />
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/fabrics/all" className="transition-colors hover:text-brand">Fabrics</Link>
          <Link href="/#testimonials" className="transition-colors hover:text-brand">Testimonials</Link>
          <GiftFooterLink />
        </nav>
      </div>
    </footer>
  );
}
