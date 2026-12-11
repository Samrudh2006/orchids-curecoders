import { describe, it, expect } from "vitest";
import { cosineSimilarity, searchSimilarChunks } from "../vectorSearch.js";

const chunk = (text, embedding) => ({ chunkText: text, embedding: JSON.stringify(embedding) });

describe("cosineSimilarity", () => {
  it("scores an identical direction as 1", () => {
    expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 6);
  });

  it("scores opposite directions as -1", () => {
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1, 6);
  });

  it("returns 0 for vectors of different lengths instead of comparing garbage", () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2])).toBe(0);
  });

  it("returns 0 for a zero vector rather than dividing by zero", () => {
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });
});

describe("searchSimilarChunks", () => {
  it("ranks the closest chunk first", () => {
    const chunks = [
      chunk("far", [0, 1, 0]),
      chunk("closest", [1, 0.05, 0]),
      chunk("middle", [1, 1, 0]),
    ];
    const top = searchSimilarChunks([1, 0, 0], chunks, 3);
    expect(top.map((c) => c.chunkText)).toEqual(["closest", "middle", "far"]);
  });

  it("returns the requested number of chunks", () => {
    const chunks = [chunk("a", [1, 0]), chunk("b", [0, 1]), chunk("c", [1, 1])];
    expect(searchSimilarChunks([1, 0], chunks, 2)).toHaveLength(2);
  });

  it("returns nothing for a workspace with no chunks", () => {
    expect(searchSimilarChunks([1, 0], [], 3)).toEqual([]);
  });

  it("does not throw on an embedding that is not valid JSON", () => {
    const chunks = [{ chunkText: "broken", embedding: "not json" }, chunk("good", [1, 0])];
    const top = searchSimilarChunks([1, 0], chunks, 2);
    expect(top.map((c) => c.chunkText)).toEqual(["good", "broken"]);
  });

  it("keeps a vector from another model out of the ranking instead of scoring it", () => {
    const chunks = [chunk("different model", [1, 0, 0, 0]), chunk("same model", [1, 0])];
    const top = searchSimilarChunks([1, 0], chunks, 2);
    expect(top[0].chunkText).toBe("same model");
  });
});
