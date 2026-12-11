import { describe, it, expect } from "vitest";
import { countAgentResults, buildFallbackSummary, splitReportAndVoice, degradedReason } from "../synthesisFallback.js";

describe("countAgentResults", () => {
  it("counts the client's shape, one object per agent keyed by agent name", () => {
    const results = [
      { clinical_trials: { trials: [{ id: "NCT1" }] } },
      { patents: { patents: [] } },
      { market_data: { therapy: "GLP-1" } },
    ];
    expect(countAgentResults(results)).toBe(3);
  });

  it("counts the older { name, data } and { name, result } shapes", () => {
    expect(countAgentResults([{ data: { a: 1 } }, { result: { b: 2 } }])).toBe(2);
  });

  it("does not count empty entries", () => {
    expect(countAgentResults([{}, null, undefined, { errors: [] }])).toBe(1);
    expect(countAgentResults([])).toBe(0);
  });

  it("counts a map keyed by agent name", () => {
    expect(countAgentResults({ market_data: { therapy: "x" }, patents: {} })).toBe(1);
  });

  it("treats a missing or unusable payload as zero", () => {
    expect(countAgentResults(null)).toBe(0);
    expect(countAgentResults(undefined)).toBe(0);
    expect(countAgentResults("nope")).toBe(0);
  });
});

describe("buildFallbackSummary", () => {
  it("tells a visitor what happened and how many agents answered", () => {
    const text = buildFallbackSummary({
      prompt: "semaglutide trials",
      results: [{ clinical_trials: { trials: [] } }, { patents: { patents: [] } }],
    });
    expect(text).toContain("The AI summary is not available right now");
    expect(text).toContain("2 agents answered");
    expect(text).not.toContain("0 agents");
  });

  it("says one agent, not one agents", () => {
    const text = buildFallbackSummary({ prompt: "p", results: [{ x: { a: 1 } }] });
    expect(text).toContain("1 agent answered");
  });

  it("keeps developer detail off the page", () => {
    const text = buildFallbackSummary({ prompt: "p", results: [] });
    expect(text).not.toMatch(/API_KEY|GEMINI|GROQ|provider|generateResponse|status: 5/i);
  });
});

describe("degradedReason", () => {
  it("carries the technical reason for the logs and the response body", () => {
    expect(degradedReason("All AI providers failed during generateResponse.")).toBe(
      "All AI providers failed during generateResponse.",
    );
  });

  it("has an honest default when there is no error at all", () => {
    expect(degradedReason("")).toMatch(/No language model provider is configured/);
    expect(degradedReason(undefined)).toMatch(/No language model provider is configured/);
  });
});

describe("splitReportAndVoice", () => {
  it("splits the report from the spoken summary at the marker", () => {
    const { report, voice } = splitReportAndVoice(
      "### Report\nMarket is growing.\n\n---VOICE---\nGLP-1 is growing fast.\n",
    );
    expect(report).toBe("### Report\nMarket is growing.");
    expect(voice).toBe("GLP-1 is growing fast.");
  });

  it("accepts the marker with spaces or a different dash count", () => {
    expect(splitReportAndVoice("A\n-- VOICE --\nB").voice).toBe("B");
    expect(splitReportAndVoice("A\n-----voice-----\nB").voice).toBe("B");
  });

  it("treats a reply with no marker as a report only", () => {
    const { report, voice } = splitReportAndVoice("Just a report.");
    expect(report).toBe("Just a report.");
    expect(voice).toBe("");
  });

  it("does not mistake a mention of the word for the marker", () => {
    const { report, voice } = splitReportAndVoice("The VOICE marker is described here.");
    expect(report).toBe("The VOICE marker is described here.");
    expect(voice).toBe("");
  });


  it("ignores a marker that sits inside a fenced code block", () => {
    const text = [
      "### Report",
      "The pipeline emits:",
      "```",
      "---VOICE---",
      "```",
      "That is all.",
      "---VOICE---",
      "Spoken line.",
    ].join("\n");
    const { report, voice } = splitReportAndVoice(text);
    expect(report).toContain("---VOICE---");
    expect(report).toContain("That is all.");
    expect(voice).toBe("Spoken line.");
  });

  it("splits at the first marker and strips repeats from the spoken line", () => {
    const { report, voice } = splitReportAndVoice("Report\n---VOICE---\nLine\n---VOICE---\nMore");
    expect(report).toBe("Report");
    expect(voice).toBe("Line\nMore");
  });

  it("handles an empty or missing reply without throwing", () => {
    expect(splitReportAndVoice("")).toEqual({ report: "", voice: "" });
    expect(splitReportAndVoice(undefined)).toEqual({ report: "", voice: "" });
    expect(splitReportAndVoice(null)).toEqual({ report: "", voice: "" });
  });
});
