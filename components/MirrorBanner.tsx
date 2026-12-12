import React, { useState } from "react";

// Where the real site lives. The mirror's banner links here, and the rebuild
// script refuses to publish if this string goes missing from the bundle.
export const LIVE_SITE = "https://curecoders-ai.vercel.app";

const DISMISS_KEY = "curecoders_mirror_banner_dismissed";

/**
 * The GitHub Pages build is a static copy: the pages render and the sample
 * reports work, but research needs the API that only the real host runs. A
 * visitor who lands here from a stale link deserves to know that before they
 * type a question, so the banner sits above the header and says it once.
 *
 * Only a mirror build includes this component (VITE_MIRROR=1), so the real
 * site never pays for it.
 */
const MirrorBanner: React.FC = () => {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  return (
    <div role="status" className="border-b border-sky-200 bg-sky-50 px-4 py-2 text-sm text-sky-950">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-semibold">This is a static copy of CureCoders.</span>
        <span className="text-sky-900">
          Browsing and the sample reports work here. Live research runs on the main site.
        </span>
        <a
          className="ml-auto rounded border border-sky-400 px-2 py-0.5 font-medium hover:bg-sky-100"
          href={LIVE_SITE}
          rel="noreferrer noopener"
        >
          Open the live site
        </a>
        <button
          type="button"
          className="rounded px-2 py-0.5 text-sky-900 underline underline-offset-2"
          onClick={() => {
            try {
              localStorage.setItem(DISMISS_KEY, "1");
            } catch {
              // A browser with storage blocked still gets to dismiss it.
            }
            setDismissed(true);
          }}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
};

export default MirrorBanner;
