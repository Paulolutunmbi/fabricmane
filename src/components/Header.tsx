import Image from "next/image";
import Link from "next/link";
import { contactLink } from "@/lib/whatsapp";
import { SearchForm } from "./SearchForm";

export function Header() {
  const whatsapp = contactLink();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur-sm">
      <div className="wrap flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
        <Link href="/" aria-label="The Fabric Mane, home" className="shrink-0">
          <Image src="/logos/logo/logo-full-250w.png" alt="The Fabric Mane" width={250} height={155} loading="eager" className="h-11 w-auto sm:h-12" />
        </Link>

        <nav aria-label="Main" className="ml-auto flex items-center gap-1 text-sm font-medium sm:gap-3 sm:text-base">
          <Link href="/fabrics" className="rounded-full px-3 py-2 transition-colors hover:text-brand">
            Fabrics
          </Link>
          <Link href="/#testimonials" className="rounded-full px-3 py-2 transition-colors hover:text-brand">
            Testimonials
          </Link>
          {whatsapp && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-brand px-4 py-2 text-white transition-colors hover:bg-brand-dark"
            >
              WhatsApp
            </a>
          )}
        </nav>

        <SearchForm className="order-last w-full sm:order-none sm:w-72 lg:w-96" />
      </div>
    </header>
  );
}
