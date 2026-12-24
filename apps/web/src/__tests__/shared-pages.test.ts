import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** The doctor's pages stay apart from the app, and no copy of them is kept. */

const app = path.join(process.cwd(), "src/app");
const read = (file: string) => readFileSync(path.join(app, file), "utf8");

describe("the doctor's pages", () => {
  it("have a root layout of their own, without the app's providers", () => {
    expect(readdirSync(app)).not.toContain("layout.tsx");
    const layout = read("shared/layout.tsx");
    expect(layout).toContain("<html");
    expect(layout).not.toMatch(/providers|serwist|AppChrome/i);
  });

  it("import nothing that opens the local database or the settings", () => {
    const files = [
      ...["layout.tsx", "page.tsx", "open/page.tsx", "record/page.tsx"].map((f) => path.join(app, "shared", f)),
      ...["src/components/shared-record", "src/lib/care"].flatMap((dir) =>
        readdirSync(dir).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.")).map((f) => path.join(process.cwd(), dir, f)),
      ),
    ];
    expect(files.length).toBeGreaterThan(15);
    for (const file of files)
      expect(readFileSync(file, "utf8"), file).not.toMatch(/from "(@\/lib\/db|@\/stores\/|@\/lib\/sync|@\/lib\/[a-z-]+-service|dexie)/);
  });

  it("are never cached by the app's service worker", () => {
    const rule = /sameOrigin && (\/.+\/)\.test\(url\.pathname\)/.exec(read("sw.ts"));
    const pattern = new RegExp(rule![1]!.slice(1, -1));
    for (const url of ["/shared", "/shared/record", "/api/shared/record", "/api/care/doctors"]) expect(pattern.test(url), url).toBe(true);
    for (const url of ["/", "/care", "/api/sync/pull", "/shared-things"]) expect(pattern.test(url), url).toBe(false);
    expect(read("sw.ts").indexOf("NetworkOnly()")).toBeLessThan(read("sw.ts").indexOf("...defaultCache"));
  });

  it("are not stored, not indexed and send no referrer", async () => {
    const { default: config } = (await import("../../next.config.mjs")) as unknown as {
      default: { headers: () => Promise<{ source: string; headers: { key: string; value: string }[] }[]> };
    };
    const rules = await config.headers();
    const at = rules.findIndex((r) => r.source === "/shared/:path*");
    expect(Object.fromEntries(rules[at]!.headers.map((h) => [h.key, h.value]))).toMatchObject({
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": expect.stringContaining("noindex"),
      "Cache-Control": expect.stringContaining("no-store"),
    });
    // The last rule for a header wins, so this one comes after the general one.
    expect(at).toBeGreaterThan(rules.findIndex((r) => r.source === "/(.*)" || r.source === "/:path*"));
  });
});
