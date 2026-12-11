#!/usr/bin/env node
/**
 * Remove the canonical-host guard from a mirror build.
 *
 * index.html carries a guard that sends any host other than curecoders-ai.vercel.app
 * to the same path on the canonical host before React mounts. That is right for an
 * old alias or a preview URL, and wrong for this mirror: the mirror exists for the
 * hours when the canonical host is down or capped, so a guard that bounces every
 * visitor back to it turns the fallback into a redirect loop onto a dead host. It
 * also appends the mirror's own path, so the bounce lands on a 404.
 *
 * The app's prerender script already strips this same block for builds whose host
 * is not the canonical one; this does it for the mirror build and then fails if
 * the block is still there.
 */
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../dist/index.html", import.meta.url);
const html = readFileSync(file, "utf8");
const stripped = html.replace(/\s*<!-- Only the canonical host[\s\S]*?<\/script>/, "");

if (stripped === html) {
  console.log("no canonical-host guard in dist/index.html");
} else {
  writeFileSync(file, stripped);
  console.log("removed the canonical-host guard from dist/index.html");
}

const after = readFileSync(file, "utf8");
if (after.includes("canonical-host-guard")) {
  console.error("the guard is still in the built index.html");
  process.exit(1);
}
