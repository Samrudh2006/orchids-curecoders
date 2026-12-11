import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { listenOnce, getBrowserSpeechRecognition } from "../services/voiceService";

/** A stand-in for the browser recogniser that fires whatever the test wants. */
class FakeRecognition {
  lang = "";
  interimResults = true;
  continuous = true;
  maxAlternatives = 1;
  onresult: ((event: any) => void) | null = null;
  onerror: ((event: any) => void) | null = null;
  onend: (() => void) | null = null;
  started = false;
  stopped = false;
  constructor(private behaviour: "result" | "blocked" | "silence" | "no-speech" | "start-throws" | "hang") {}
  start() {
    if (this.behaviour === "start-throws") throw new Error("nope");
    this.started = true;
    queueMicrotask(() => {
      if (this.behaviour === "result") this.onresult?.({ results: [[{ transcript: "semaglutide trials" }]] });
      if (this.behaviour === "blocked") this.onerror?.({ error: "not-allowed" });
      if (this.behaviour === "no-speech") this.onerror?.({ error: "no-speech" });
      if (this.behaviour === "silence") this.onend?.();
    });
  }
  stop() {
    this.stopped = true;
  }
}

type Behaviour = ConstructorParameters<typeof FakeRecognition>[0];

/** A constructor that builds a FakeRecognition with the wanted behaviour. */
const asCtor = (behaviour: Behaviour) =>
  class extends FakeRecognition {
    constructor() {
      super(behaviour);
    }
  };

describe("listenOnce", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns what the user said", async () => {
    const result = await listenOnce(asCtor("result") as any);
    expect(result.transcript).toBe("semaglutide trials");
    expect(result.error).toBeUndefined();
  });

  it("says plainly when the microphone is blocked", async () => {
    const result = await listenOnce(asCtor("blocked") as any);
    expect(result.transcript).toBe("");
    expect(result.error).toMatch(/Microphone access was blocked/);
  });

  it("treats silence as nothing said, not as an error", async () => {
    const ended = await listenOnce(asCtor("silence") as any);
    expect(ended.transcript).toBe("");
    expect(ended.error).toBeUndefined();
    const noSpeech = await listenOnce(asCtor("no-speech") as any);
    expect(noSpeech.transcript).toBe("");
    expect(noSpeech.error).toBeUndefined();
  });

  it("says plainly when the browser has no recogniser", async () => {
    const result = await listenOnce(null);
    expect(result.transcript).toBe("");
    expect(result.error).toMatch(/no speech recognition/i);
  });

  it("says plainly when recognition cannot start", async () => {
    const result = await listenOnce(asCtor("start-throws") as any);
    expect(result.error).toMatch(/could not start/i);
  });

  it("stops at the timeout and lets the caller stop it early", async () => {
    let stop: (() => void) | undefined;
    const pending = listenOnce(asCtor("hang") as any, { timeoutMs: 1000, onStart: (s) => { stop = s; } });
    await vi.advanceTimersByTimeAsync(1200);
    const timedOut = await pending;
    expect(timedOut.transcript).toBe("");

    const second = listenOnce(asCtor("hang") as any, { timeoutMs: 60000, onStart: (s) => { stop = s; } });
    stop?.();
    const stopped = await second;
    expect(stopped.transcript).toBe("");
    expect(stopped.error).toBeUndefined();
  });
});

describe("getBrowserSpeechRecognition", () => {
  it("is null when the browser has no recogniser", () => {
    const original = globalThis.window;
    (globalThis as any).window = {};
    expect(getBrowserSpeechRecognition()).toBeNull();
    (globalThis as any).window = original;
  });

  it("finds the prefixed implementation", () => {
    (globalThis as any).window = { webkitSpeechRecognition: FakeRecognition };
    expect(getBrowserSpeechRecognition()).toBe(FakeRecognition as any);
    (globalThis as any).window = {};
  });
});
