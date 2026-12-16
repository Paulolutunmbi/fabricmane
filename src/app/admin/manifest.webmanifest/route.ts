/** Web app manifest for the admin app only (the storefront has its own and is not installable as the admin). */
import { adminBase } from "@/lib/admin/paths";

/** start_url and scope follow the admin base: /admin (admin subdomain in strict mode, previews, localhost), or / on the legacy admin host. */
export function GET(request: Request) {
  const base = adminBase((request.headers.get("host") ?? "").split(":")[0]) || "/";
  const manifest = {
    name: "Fabric Mane Admin",
    short_name: "FM Admin",
    description: "Manage The Fabric Mane by chatting.",
    start_url: base,
    scope: base,
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#e32f2d",
    icons: [
      { src: "/admin-icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/admin-icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/admin-icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" },
  });
}
