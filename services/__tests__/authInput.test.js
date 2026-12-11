import { describe, it, expect } from "vitest";
import { normaliseEmail, emailProblem, passwordProblem } from "../authInput.js";

describe("normaliseEmail", () => {
  it("trims and lowercases", () => {
    expect(normaliseEmail("  Test@Example.COM ")).toBe("test@example.com");
  });
  it("turns nothing into an empty string", () => {
    expect(normaliseEmail(undefined)).toBe("");
    expect(normaliseEmail(null)).toBe("");
  });
});

describe("emailProblem", () => {
  it("accepts a normal address", () => {
    expect(emailProblem("a@b.co")).toBeNull();
  });
  it("rejects missing, malformed and overlong addresses", () => {
    expect(emailProblem("")).toBeTruthy();
    expect(emailProblem("nope")).toBeTruthy();
    expect(emailProblem("a@b")).toBeTruthy();
    expect(emailProblem(`${"a".repeat(250)}@b.co`)).toBeTruthy();
  });
});

describe("passwordProblem", () => {
  it("requires 8 characters at registration", () => {
    expect(passwordProblem("abc")).toMatch(/at least 8/);
    expect(passwordProblem("secretpass123")).toBeNull();
  });
  it("stops at the 72 bytes bcrypt actually uses", () => {
    expect(passwordProblem("a".repeat(73))).toMatch(/at most 72/);
    expect(passwordProblem("a".repeat(72))).toBeNull();
  });
  it("does not impose the policy on login", () => {
    expect(passwordProblem("abc", { forRegistration: false })).toBeNull();
  });
});
