import { useCallback, useEffect, useState } from "react";
import { getApiUrl } from "../../services/apiConfig";

/**
 * One honest line when the API behind the page is not answering.
 *
 * The site is served from two hosts (Vercel and the GitHub Pages mirror) and
 * the whole API is a single serverless function. When it is down, failing or
 * capped, each page fails on its own, which reads like a bug in the page. This
 * says what is actually happening, once, at the top, and clears itself when
 * the service answers again.
 *
 * /api/status is a real endpoint, so a 404 means there is no API behind this
 * origin (the GitHub Pages mirror has none) and a 401 or 403 still means the
 * server answered. A network failure, a 404 or a 5xx counts as down.
 */

const PROBE_TIMEOUT_MS = 8000;
const RECHECK_MS = 60000;

type Status = "checking" | "up" | "down" | "no-api";

const MAIN_SITE = "https://curecoders-ai.vercel.app";

const probe = async (signal: AbortSignal): Promise<Status> => {
  try {
    const response = await fetch(`${getApiUrl()}/api/status`, {
      signal,
      headers: { Accept: "application/json" },
    });
    const status = response.status;
    // A 404 on our own origin means there is no API behind this host at all: this
    // is the static GitHub Pages copy, not a service that has fallen over. The two
    // read very differently to a visitor, so they are reported separately.
    if (status === 404) return "no-api";
    return status >= 500 ? "down" : "up";
  } catch {
    return "down";
  }
};

const ServiceStatusBanner = () => {
  const [status, setStatus] = useState<Status>("checking");
  const [dismissed, setDismissed] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const check = useCallback(async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
    const next = await probe(controller.signal);
    window.clearTimeout(timeout);
    setStatus(next);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const run = async () => {
      await check();
      if (!cancelled) {
        timer = window.setTimeout(run, RECHECK_MS);
      }
    };
    void run();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [check]);

  if (status === "no-api" && !dismissed) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="border-b border-sky-300 bg-sky-50 px-4 py-2 text-sm text-sky-950"
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold">This is a static copy of CureCoders.</span>
          <span className="text-sky-900">
            Browsing and the sample reports work here. Live research runs on the main site.
          </span>
          <a
            className="ml-auto rounded border border-sky-400 px-2 py-0.5 font-medium hover:bg-sky-100"
            href={MAIN_SITE}
            rel="noreferrer noopener"
          >
            Open the live site
          </a>
          <button
            type="button"
            className="rounded px-2 py-0.5 text-sky-900 underline underline-offset-2"
            onClick={() => setDismissed(true)}
          >
            Dismiss
          </button>
        </div>
      </div>
    );
  }

  if (status !== "down" || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-950"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold">Live services are not answering right now.</span>
        <span className="text-amber-900">
          Browsing and the sample reports still work. New research runs, uploads and exports
          will fail until the service is back.
        </span>
        <button
          type="button"
          className="ml-auto rounded border border-amber-400 px-2 py-0.5 font-medium hover:bg-amber-100 disabled:opacity-60"
          disabled={retrying}
          onClick={async () => {
            setRetrying(true);
            const next = await check();
            setRetrying(false);
            if (next === "up") setDismissed(true);
          }}
        >
          {retrying ? "Checking..." : "Check again"}
        </button>
        <button
          type="button"
          className="rounded px-2 py-0.5 text-amber-900 underline underline-offset-2"
          onClick={() => setDismissed(true)}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
};

export default ServiceStatusBanner;
