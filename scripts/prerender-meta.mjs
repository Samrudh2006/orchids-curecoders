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
let template = readFileSync(templatePath, "utf8");

// Two kinds of build must not carry the canonical-host guard. A Vercel preview
// answers on its own *.vercel.app URL, and the GitHub Pages mirror answers on
// samrudh2006.github.io, so both would redirect their visitor to production.
// Production builds keep it, and that is what blocks every other host serving
// this file. The mirror build sets VITE_MIRROR=1, the same variable that turns
// on the mirror banner, so the guard and the banner cannot disagree.
const stripCanonicalGuard = process.env.VERCEL_ENV === "preview" || process.env.VITE_MIRROR === "1";

// The mirror is served from a sub-path, so every absolute asset path in the
// HTML has to carry that base. index.html marks those paths with __BASE__ so
// the substitution is explicit rather than a regex over anything that looks
// like a URL; a normal build replaces it with nothing.
const assetBase = (process.env.VITE_BASE || "").replace(/\/$/, "");
const applyBase = (html) => html.split("__BASE__").join(assetBase);

if (stripCanonicalGuard) {
  template = template.replace(/\s*<!-- Only the canonical host[\s\S]*?<\/script>/, "");
  if (template.includes("canonical-host-guard")) {
    console.error("prerender-meta: this build still contains the canonical-host guard");
    process.exit(1);
  }
}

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

// The 404 page is served with a 404 status for any path that is not a route.
// It used to be a copy of the homepage head, which told crawlers that every
// unknown URL was the homepage: index,follow plus a canonical pointing at "/".
// It now says what it is, is not indexed, and claims no canonical.
const headFor404 = (html) => {
  let out = html;
  out = replaceTag(out, /<title>[\s\S]*?<\/title>/, () => `<title>Page not found | CureCoders</title>`);
  out = replaceTag(
    out,
    /<meta\s+name="robots"\s+content="[\s\S]*?"\s*\/>/,
    () => `<meta name="robots" content="noindex, follow" />`,
  );
  out = out.replace(/\s*<link rel="canonical" href="[\s\S]*?"\s*\/>/, "");
  out = out.replace(/\s*<meta property="og:url" content="[\s\S]*?"\s*\/>/, "");
  return out;
};

let written = 0;
for (const route of routes) {
  const html = applyBase(headFor(template, route));
  if (route.path === "/") {
    writeFileSync(templatePath, html);
    writeFileSync(join(dist, "404.html"), headFor404(html));
    written += 1;
    continue;
  }
  const dir = join(dist, route.path.replace(/^\//, ""));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "index.html"), html);
  written += 1;
}

// Sitemap and robots are generated from the same source, so the canonical host
// lives in exactly one place (seo/routes.json).
const sitemap = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...routes
    .filter((route) => !route.noindex)
    .map((route) => {
      const loc = site + (route.path === "/" ? "/" : route.path);
      const priority = route.path === "/" ? "1.0" : "0.8";
      return `  <url><loc>${loc}</loc><changefreq>monthly</changefreq><priority>${priority}</priority></url>`;
    }),
  "</urlset>",
  "",
].join("\n");
writeFileSync(join(dist, "sitemap.xml"), sitemap);

const robots = [
  "User-agent: *",
  "Allow: /",
  ...routes.filter((route) => route.noindex).map((route) => `Disallow: ${route.path}`),
  "Disallow: /api/",
  "",
  `Sitemap: ${site}/sitemap.xml`,
  "",
].join("\n");
writeFileSync(join(dist, "robots.txt"), robots);

console.log(
  `prerender-meta: wrote per-route head for ${written} routes, sitemap.xml and robots.txt for ${site}`,
);
