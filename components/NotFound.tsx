import { useEffect } from "react";
import { Link } from "react-router-dom";

/**
 * Shown for any path that is not one of the app's routes.
 * The site is a single-page app, so an unknown address used to render
 * nothing at all: a blank page with the header and footer around it.
 */
export default function NotFound() {
  useEffect(() => {
    const previous = document.title;
    document.title = "Page not found — CureCoders";
    return () => { document.title = previous; };
  }, []);

  return (
    <section className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-6 py-20 text-center">
      <p className="mb-3 font-mono text-sm font-semibold tracking-widest text-primary dark:text-primary-light">ERROR 404</p>
      <h1 className="mb-4 font-display text-3xl font-semibold text-slate-900 dark:text-white sm:text-4xl">
        This page is not part of CureCoders
      </h1>
      <p className="mb-8 max-w-md text-base leading-relaxed text-slate-600 dark:text-slate-300">
        The address may be mistyped, or the page may have moved. The research workspace, worked
        examples and the API reference are all one click away.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/"
          className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-dark"
        >
          Back to the workspace
        </Link>
        <Link
          to="/samples"
          className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-primary hover:text-primary dark:text-primary-light dark:border-slate-700 dark:text-slate-200"
        >
          See worked examples
        </Link>
        <Link
          to="/apis"
          className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-primary hover:text-primary dark:text-primary-light dark:border-slate-700 dark:text-slate-200"
        >
          API reference
        </Link>
      </div>
    </section>
  );
}
