import { describe, expect, it } from "vitest";
import { formatDate, initials } from "../lib/format";

describe("formatDate", () => {
  it("formats ISO dates in en-GB, Europe/London", () => {
    expect(formatDate("2026-11-27T12:00:00Z")).toBe("27 Nov 2026");
  });

  it("uses London time near midnight UTC (BST)", () => {
    expect(formatDate("2026-06-30T23:30:00Z")).toBe("1 Jul 2026");
  });

  it.each([null, undefined, "", "not-a-date"])("returns a dash for %s", (value) => {
    expect(formatDate(value as string | null | undefined)).toBe("—");
  });
});

describe("initials", () => {
  it.each([
    ["Alex Morgan", "AM"],
    ["mary jane watson", "MW"],
    ["Cher", "CH"],
    ["alex.morgan@example.com", "AM"],
    ["jo_bloggs@example.com", "JB"],
    ["sam@example.com", "SA"],
  ])("%s → %s", (input, expected) => {
    expect(initials(input)).toBe(expected);
  });
});
