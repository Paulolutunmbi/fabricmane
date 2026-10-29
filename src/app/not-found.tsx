import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { NotFoundBody } from "@/components/NotFoundBody";

/** Global 404 (unknown URLs, and /admin on the public domain): the storefront chrome around the usual message. */
export default function GlobalNotFound() {
  return (
    <>
      <Header />
      <main className="flex-1">
        <NotFoundBody />
      </main>
      <Footer />
    </>
  );
}
