import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import seo from "../seo/routes.json";

interface RouteMeta {
  path: string;
  title: string;
  description: string;
  noindex?: boolean;
}

const SITE: string = (seo as { site: string }).site;
const ROUTES = (seo as { routes: RouteMeta[] }).routes;

const metaFor = (pathname: string): RouteMeta | undefined => {
  const clean = pathname.replace(/\/+$/, "") || "/";
  return ROUTES.find((r) => r.path === clean);
};

const setMeta = (selector: string, attr: "content" | "href", value: string) => {
  const el = document.head.querySelector(selector);
  if (el) el.setAttribute(attr, value);
};

const setRobots = (noindex: boolean) => {
  const el = document.head.querySelector('meta[name="robots"]');
  if (el) el.setAttribute("content", noindex ? "noindex, follow" : "index, follow");
};

/**
 * Keeps the document head in step with the current route: title, description,
 * canonical URL and the Open Graph / Twitter mirrors. The same values are baked
 * into each route's HTML at build time (scripts/prerender-meta.mjs) so crawlers
 * that do not run JavaScript see them too.
 */
const SeoManager: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const meta = metaFor(pathname);
    const url = SITE + (meta && meta.path !== "/" ? meta.path : "/");

    if (meta) {
      document.title = meta.title;
      setMeta('meta[name="description"]', "content", meta.description);
      setMeta('meta[property="og:title"]', "content", meta.title);
      setMeta('meta[property="og:description"]', "content", meta.description);
      setMeta('meta[name="twitter:title"]', "content", meta.title);
      setMeta('meta[name="twitter:description"]', "content", meta.description);
      setRobots(Boolean(meta.noindex));
    } else {
      // Unknown route (the 404 page sets its own title): keep it out of the index.
      setRobots(true);
    }

    setMeta('link[rel="canonical"]', "href", url);
    setMeta('meta[property="og:url"]', "content", url);
  }, [pathname]);

  return null;
};

export default SeoManager;
