// Writes one HTML entry point per route into dist/, each with its own title,
// description, canonical URL and social tags. Vercel serves a matching file
// before it applies the SPA rewrite, so /architecture gets its own head
// without shipping a server-side renderer.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const templatePath = join(dist, "index.html");

if (!existsSync(templatePath)) {
  console.error("prerender-meta: dist/index.html is missing, run vite build first");
  process.exit(1);
}

const { site, routes } = JSON.parse(readFileSync(join(root, "seo", "routes.json"), "utf8"));
const template = readFileSync(templatePath, "utf8");

const escapeAttr = (value) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

const replaceTag = (html, pattern, build) => {
  if (!pattern.test(html)) {
    throw new Error(`prerender-meta: head tag not found for ${pattern}`);
  }
  return html.replace(pattern, build);
};

const headFor = (html, route) => {
  const url = site + (route.path === "/" ? "/" : route.path);
  const title = escapeAttr(route.title);
  const description = escapeAttr(route.description);

  let out = html;
  out = replaceTag(out, /<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`);
  out = replaceTag(
    out,
    /<meta\s+name="description"\s+content="[\s\S]*?"\s*\/>/,
    () => `<meta name="description" content="${description}" />`,
  );
  out = replaceTag(
    out,
    /<meta name="robots" content="[\s\S]*?"\s*\/>/,
    () => `<meta name="robots" content="${route.noindex ? "noindex, follow" : "index, follow"}" />`,
  );
  out = replaceTag(
    out,
    /<link rel="canonical" href="[\s\S]*?"\s*\/>/,
    () => `<link rel="canonical" href="${url}" />`,
  );
  out = replaceTag(
    out,
    /<meta property="og:title" content="[\s\S]*?"\s*\/>/,
    () => `<meta property="og:title" content="${title}" />`,
  );
  out = replaceTag(
    out,
    /<meta\s+property="og:description"\s+content="[\s\S]*?"\s*\/>/,
    () => `<meta property="og:description" content="${description}" />`,
  );
  out = replaceTag(
    out,
    /<meta property="og:url" content="[\s\S]*?"\s*\/>/,
    () => `<meta property="og:url" content="${url}" />`,
  );
  out = replaceTag(
    out,
    /<meta name="twitter:title" content="[\s\S]*?"\s*\/>/,
    () => `<meta name="twitter:title" content="${title}" />`,
  );
  out = replaceTag(
    out,
    /<meta\s+name="twitter:description"\s+content="[\s\S]*?"\s*\/>/,
    () => `<meta name="twitter:description" content="${description}" />`,
  );
  return out;
};

let written = 0;
for (const route of routes) {
  const html = headFor(template, route);
  if (route.path === "/") {
    writeFileSync(templatePath, html);
    written += 1;
    continue;
  }
  const dir = join(dist, route.path.replace(/^\//, ""));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), html);
  written += 1;
}

console.log(`prerender-meta: wrote per-route head for ${written} routes`);
