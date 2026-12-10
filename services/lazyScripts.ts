/**
 * Export libraries are only needed when the user exports. Loading them at page
 * load cost about two seconds of main-thread work on a mid-range phone, so they
 * are fetched on first use instead and cached for the rest of the session.
 */
const pending = new Map<string, Promise<void>>();

export const EXPORT_LIBS = {
  html2canvas: "https://unpkg.com/html2canvas@1.4.1/dist/html2canvas.min.js",
  jsPDF: "https://unpkg.com/jspdf@2.5.1/dist/jspdf.umd.min.js",
  chart: "https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.js",
  chartDates: "https://cdn.jsdelivr.net/npm/chartjs-adapter-date-fns@3.0.0/dist/chartjs-adapter-date-fns.bundle.min.js",
  xlsx: "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",
  pptxgen: "https://unpkg.com/pptxgenjs@3.12.0/dist/pptxgen.bundle.js",
} as const;

export function loadScript(src: string): Promise<void> {
  const existing = pending.get(src);
  if (existing) return existing;
  const promise = new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      pending.delete(src);
      reject(new Error(`Failed to load ${src}`));
    };
    document.head.appendChild(el);
  });
  pending.set(src, promise);
  return promise;
}

/** Chart.js with its date adapter, plus the pharmaceutical defaults the PDF uses. */
export async function loadCharts(): Promise<void> {
  await loadScript(EXPORT_LIBS.chart);
  await loadScript(EXPORT_LIBS.chartDates);
  const Chart = (window as any).Chart;
  if (Chart) {
    Chart.defaults.font.family = "Inter, sans-serif";
    Chart.defaults.color = "#334155";
    Chart.defaults.backgroundColor = "#f8fafc";
  }
}

export async function loadPdfLibs(): Promise<void> {
  await Promise.all([loadScript(EXPORT_LIBS.html2canvas), loadScript(EXPORT_LIBS.jsPDF), loadCharts()]);
}

export const loadExcelLib = () => loadScript(EXPORT_LIBS.xlsx);
export const loadPptxLib = () => loadScript(EXPORT_LIBS.pptxgen);
