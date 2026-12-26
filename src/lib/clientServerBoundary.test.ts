import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

/*
 * A browser component that imports a module which loads the service-role
 * client crashes the page (the server env check throws in the browser).
 * This walks every "use client" file's value imports from @/lib (two levels
 * deep) and fails if any reaches supabaseAdmin.
 */
const ROOT = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

function libFile(spec: string): string | null {
  for (const ext of [".ts", ".tsx", "/index.ts"]) {
    const p = join(ROOT, "src", spec.replace(/^@\//, "") + ext);
    if (existsSync(p)) return p;
  }
  return null;
}

function valueImports(src: string): string[] {
  return [...src.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["'](@\/lib\/[^"']+)["']/gm)].map((m) => m[1]);
}

function reachesAdmin(file: string, depth: number, seen = new Set<string>()): string | null {
  if (seen.has(file)) return null;
  seen.add(file);
  const src = readFileSync(file, "utf8");
  for (const spec of valueImports(src)) {
    if (spec === "@/lib/supabaseAdmin") return file;
    const next = libFile(spec);
    const hit = next && depth > 0 ? reachesAdmin(next, depth - 1, seen) : null;
    if (hit) return `${file} -> ${hit}`;
  }
  return null;
}

describe("client components never load the service-role client", () => {
  const clientFiles = walk(join(ROOT, "src/app")).filter((f) => /^["']use client["']/m.test(readFileSync(f, "utf8")));

  it("finds client components to check", () => {
    expect(clientFiles.length).toBeGreaterThan(50);
  });

  it.each(clientFiles.map((f) => [f.slice(ROOT.length + 1), f]))("%s", (_rel, file) => {
    expect(reachesAdmin(file, 2)).toBeNull();
  });
});
