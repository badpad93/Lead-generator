#!/usr/bin/env node
/**
 * Prints the manifest pins for the approved Apex files, and where each one
 * goes in the private `outreach-assets` bucket. Reads only; uploads nothing.
 *
 *   node scripts/outreach/pin-assets.mjs <folder with the approved files>
 *
 * The bank application is left out on purpose: it is on hold.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const FILES = [
  ["signature", "James Padden Signature.png", "png", "89504e470d0a1a0a"],
  ["program_booklet", "Apex Program Booklet.pdf", "pdf", "255044462d"],
  ["vendera_spec", "VendEra Spec Sheet.png", "png", "89504e470d0a1a0a"],
];
const folder = process.argv[2];
if (!folder) {
  console.error("Usage: node scripts/outreach/pin-assets.mjs <folder>");
  process.exit(2);
}
for (const [key, name, ext, magic] of FILES) {
  const bytes = readFileSync(join(folder, name));
  if (!bytes.toString("hex", 0, magic.length / 2).startsWith(magic)) throw new Error(`${name} is not a real ${ext.toUpperCase()} file`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  process.stdout.write(`${key}: bytes: ${bytes.length}, sha256: "${sha256}"\n  upload to outreach-assets/${key}/v1/${sha256}.${ext}\n`);
}
