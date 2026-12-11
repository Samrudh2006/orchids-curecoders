/**
 * Export libraries are only needed when the user exports. Loading them at page
 * load cost about two seconds of main-thread work on a mid-range phone, so they
 * are fetched on first use instead and cached for the rest of the session.
 *
 * They are imported from the npm packages in package.json and bundled by Vite
 * into their own lazy chunks, so an export never reaches a third-party CDN. The
 * browser only ever loads code this site built and serves itself.
 */
const pending = new Map<string, Promise<void>>();

function once(key: string, load: () => Promise<void>): Promise<void> {
  const existing = pending.get(key);
  if (existing) return existing;
  const promise = load().catch((error) => {
    // Let a failed load be retried on the next click.
    pending.delete(key);
    throw error;
  });
  pending.set(key, promise);
  return promise;
}

type ChartCtor = typeof import("chart.js/auto").default;

/** The window globals are declared in types/global.d.ts; this module fills them in. */
const setWindow = (name: string, value: unknown) => {
  (window as unknown as Record<string, unknown>)[name] = value;
};

/** Chart.js (auto-registering build) with its date adapter, plus the report's defaults. */
export async function loadCharts(): Promise<void> {
  await once("charts", async () => {
    const [{ default: Chart }] = await Promise.all([
      import("chart.js/auto"),
      import("chartjs-adapter-date-fns"),
    ]);
    Chart.defaults.font.family = "Inter, sans-serif";
    Chart.defaults.color = "#334155";
    Chart.defaults.backgroundColor = "#f8fafc";
    setWindow("Chart", Chart as ChartCtor);
  });
}

export async function loadPdfLibs(): Promise<void> {
  await Promise.all([
    once("html2canvas", async () => {
      const { default: html2canvas } = await import("html2canvas");
      setWindow("html2canvas", html2canvas);
    }),
    once("jspdf", async () => {
      const { jsPDF } = await import("jspdf");
      setWindow("jspdf", { jsPDF });
    }),
    loadCharts(),
  ]);
}

export const loadExcelLib = () =>
  once("xlsx", async () => {
    const XLSX = await import("xlsx");
    setWindow("XLSX", XLSX);
  });

export const loadPptxLib = () =>
  once("pptxgenjs", async () => {
    const { default: PptxGenJS } = await import("pptxgenjs");
    setWindow("PptxGenJS", PptxGenJS);
  });
