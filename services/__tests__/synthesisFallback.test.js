import { describe, it, expect } from "vitest";
import { countAgentResults, buildFallbackSummary } from "../synthesisFallback.js";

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
  it("reports the real number of agents that returned data", () => {
    const text = buildFallbackSummary({
      prompt: "semaglutide trials",
      error: "All AI providers failed during generateResponse.",
      results: [{ clinical_trials: { trials: [] } }, { patents: { patents: [] } }],
    });
    expect(text).toContain("2 agents returned data");
    expect(text).toContain("The summary model could not be reached");
    expect(text).not.toContain("0 agents");
  });

  it("says one agent, not one agents", () => {
    const text = buildFallbackSummary({ prompt: "p", error: "", results: [{ x: { a: 1 } }] });
    expect(text).toContain("1 agent returned data");
    expect(text).toContain("No language model provider is configured");
  });
});
