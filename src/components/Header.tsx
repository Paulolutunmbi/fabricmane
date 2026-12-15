import Image from "next/image";
import Link from "next/link";
import { contactLink } from "@/lib/whatsapp";
import { SearchForm } from "./SearchForm";
import { GiftNavLink } from "./gift/GiftLinks";

export function Header() {
  const whatsapp = contactLink();
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur-sm">
      <div className="wrap flex flex-wrap items-center gap-x-2 gap-y-2 py-2 sm:gap-x-4 sm:py-3">
        <Link href="/" aria-label="The Fabric Mane, home" className="shrink-0">
          <Image src="/logos/logo/logo-full-250w.png" alt="The Fabric Mane" width={250} height={155} loading="eager" className="h-9 w-auto sm:h-12" />
        </Link>

        <nav aria-label="Main" className="ml-auto flex items-center gap-1 text-sm font-medium sm:gap-3 sm:text-base">
          <Link href="/fabrics/all" className="rounded-full px-2 py-2 transition-colors hover:text-brand sm:px-3">
            Fabrics
          </Link>
          <GiftNavLink />
          <Link href="/#testimonials" className="hidden rounded-full px-3 py-2 transition-colors hover:text-brand sm:block">
            Testimonials
          </Link>
          {whatsapp && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-brand px-3 py-1.5 text-white sm:px-4 sm:py-2 transition-colors hover:bg-brand-dark"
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
