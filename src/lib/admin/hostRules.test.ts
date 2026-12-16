/** Run: npm test */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "../../proxy";
import { adminBase } from "./paths";
import { decideHost, hostMode } from "./hostRules";

const STRICT = { ADMIN_HOST: "admin.fabricmane.com", PUBLIC_HOST: "fabricmane.com" } as unknown as NodeJS.ProcessEnv;
const KEYS = ["ADMIN_HOST", "PUBLIC_HOST", "ADMIN_HOSTS", "ADMIN_ALLOW_PATH"] as const;
let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function strictEnv() {
  process.env.ADMIN_HOST = STRICT.ADMIN_HOST;
  process.env.PUBLIC_HOST = STRICT.PUBLIC_HOST;
}

function run(url: string, method = "GET") {
  const u = new URL(url);
  return proxy(new NextRequest(url, { method, headers: { host: u.host } }));
}

describe("hostMode", () => {
  it("is legacy when either env var is unset", () => {
    assert.equal(hostMode("admin.fabricmane.com", {} as NodeJS.ProcessEnv), "legacy");
    assert.equal(hostMode("fabricmane.com", { PUBLIC_HOST: "fabricmane.com" } as unknown as NodeJS.ProcessEnv), "legacy");
  });
  it("recognises the admin host, the public host and www", () => {
    assert.equal(hostMode("admin.fabricmane.com", STRICT), "admin");
    assert.equal(hostMode("ADMIN.fabricmane.com", STRICT), "admin");
    assert.equal(hostMode("fabricmane.com", STRICT), "public");
    assert.equal(hostMode("www.fabricmane.com", STRICT), "public");
  });
  it("leaves localhost, *.localhost and *.vercel.app previews as legacy", () => {
    for (const h of ["localhost", "127.0.0.1", "admin.localhost", "fabricmane-git-x.vercel.app", "other.example"]) {
      assert.equal(hostMode(h, STRICT), "legacy", h);
    }
  });
});

describe("decideHost", () => {
  it("public /admin and /admin/* redirect to the admin host with the same path and query", () => {
    assert.deepEqual(decideHost("public", "/admin", "", STRICT), {
      action: "redirect", location: "https://admin.fabricmane.com/admin", noindex: false,
    });
    assert.equal((decideHost("public", "/admin/gifts", "?x=1", STRICT) as { location: string }).location,
      "https://admin.fabricmane.com/admin/gifts?x=1");
  });
  it("public host blocks /api/admin/* but keeps the token routes", () => {
    assert.equal(decideHost("public", "/api/admin/chat", "", STRICT).action, "notFound");
    assert.equal(decideHost("public", "/api/admin", "", STRICT).action, "notFound");
    for (const p of ["/api/gift/jobs", "/api/revalidate", "/api/gift/order", "/", "/gift", "/administrator"]) {
      assert.equal(decideHost("public", p, "", STRICT).action, "next", p);
    }
  });
  it("admin host: / goes to /admin, admin paths and assets pass, all noindex", () => {
    assert.equal((decideHost("admin", "/", "", STRICT) as { location: string }).location, "https://admin.fabricmane.com/admin");
    for (const p of ["/admin", "/admin/gifts", "/admin/login", "/admin/sw.js", "/admin/manifest.webmanifest",
      "/api/admin/chat", "/_next/static/x.js", "/admin-icons/icon-192.png", "/logos/logo.png", "/favicon.ico"]) {
      const d = decideHost("admin", p, "", STRICT);
      assert.equal(d.action, "next", p);
      assert.equal(d.noindex, true, p);
    }
  });
  it("admin host sends the public shop back to the public host and 404s other APIs", () => {
    for (const p of ["/gift", "/fabrics/lace", "/f/abc", "/search", "/sitemap.xml", "/robots.txt"]) {
      const d = decideHost("admin", p, "", STRICT) as { action: string; location: string };
      assert.equal(d.action, "redirect", p);
      assert.equal(d.location, `https://fabricmane.com${p}`);
    }
    assert.equal(decideHost("admin", "/api/revalidate", "", STRICT).action, "notFound");
    assert.equal(decideHost("admin", "/api/gift/jobs", "", STRICT).action, "notFound");
  });
});

describe("adminBase", () => {
  it("is /admin on the strict admin host, unchanged elsewhere", () => {
    assert.equal(adminBase("admin.fabricmane.com"), ""); // legacy: env unset, root paths as before
    assert.equal(adminBase("localhost"), "/admin");
    strictEnv();
    assert.equal(adminBase("admin.fabricmane.com"), "/admin");
    assert.equal(adminBase("admin.localhost"), ""); // local subdomain test keeps the legacy behaviour
  });
});

describe("proxy", () => {
  it("strict: public /admin/gifts is a 308 to the admin host", () => {
    strictEnv();
    const res = run("https://fabricmane.com/admin/gifts");
    assert.equal(res.status, 308);
    assert.equal(res.headers.get("location"), "https://admin.fabricmane.com/admin/gifts");
  });
  it("strict: www is treated as the public host", () => {
    strictEnv();
    assert.equal(run("https://www.fabricmane.com/admin").headers.get("location"), "https://admin.fabricmane.com/admin");
  });
  it("strict: admin / is a 308 to /admin with noindex", () => {
    strictEnv();
    const res = run("https://admin.fabricmane.com/");
    assert.equal(res.status, 308);
    assert.equal(res.headers.get("location"), "https://admin.fabricmane.com/admin");
    assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
  });
  it("strict: admin pages pass through with noindex; public pages are redirected away", () => {
    strictEnv();
    const ok = run("https://admin.fabricmane.com/admin/gifts");
    assert.equal(ok.headers.get("x-middleware-next"), "1");
    assert.equal(ok.headers.get("x-robots-tag"), "noindex, nofollow");
    assert.equal(run("https://admin.fabricmane.com/gift").headers.get("location"), "https://fabricmane.com/gift");
  });
  it("strict: /api/admin is 404 on the public host; token routes still pass", () => {
    strictEnv();
    assert.equal(run("https://fabricmane.com/api/admin/chat", "POST").status, 404);
    assert.equal(run("https://fabricmane.com/api/gift/jobs", "POST").headers.get("x-middleware-next"), "1");
    assert.equal(run("https://fabricmane.com/api/revalidate", "POST").headers.get("x-middleware-next"), "1");
  });
  it("strict: gift thanks pages keep their private headers", () => {
    strictEnv();
    assert.equal(run("https://fabricmane.com/gift/thanks/abc").headers.get("cache-control"), "private, no-store, max-age=0");
  });
  it("env unset: same as before (public /admin is 404, admin host rewrites to /admin)", () => {
    assert.equal(run("https://fabricmane.com/admin").status, 404);
    const res = run("https://admin.fabricmane.com/");
    assert.equal(res.headers.get("x-middleware-rewrite"), "https://admin.fabricmane.com/admin");
  });
  it("strict env set: localhost and vercel previews behave as before", () => {
    strictEnv();
    assert.equal(run("http://localhost:3000/admin").headers.get("x-middleware-next"), "1");
    assert.equal(run("http://localhost:3000/").headers.get("x-middleware-next"), "1");
    assert.equal(run("https://fabricmane-git-x.vercel.app/admin").status, 404);
    process.env.ADMIN_ALLOW_PATH = "true";
    assert.equal(run("https://fabricmane-git-x.vercel.app/admin").headers.get("x-middleware-next"), "1");
  });
});
