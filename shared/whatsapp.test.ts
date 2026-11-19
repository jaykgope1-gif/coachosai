import { describe, expect, it } from "vitest";
import { formatWhatsAppNumber, parseWhatsAppNumber } from "./whatsapp";

describe("parseWhatsAppNumber", () => {
  it.each([
    ["082 123 4567", "27821234567"],
    ["(082) 123-4567", "27821234567"],
    ["+27 82 123 4567", "27821234567"],
    ["0027821234567", "27821234567"],
    ["+44 7700 900123", "447700900123"],
    ["27821234567", "27821234567"],
  ])("%s -> %s", (input, number) => expect(parseWhatsAppNumber(input)).toEqual({ ok: true, number }));

  it("treats blank as no number", () => {
    expect(parseWhatsAppNumber("  ")).toEqual({ ok: true, number: null });
    expect(parseWhatsAppNumber(null)).toEqual({ ok: true, number: null });
  });

  it.each(["123", "082 123", "call me", "0821234567890123", "+27 82 abc"])("refuses %s", input =>
    expect(parseWhatsAppNumber(input).ok).toBe(false)
  );
});

describe("formatWhatsAppNumber", () => {
  it("shows South African numbers the local way and others with +", () => {
    expect(formatWhatsAppNumber("27821234567")).toBe("+27 82 123 4567");
    expect(formatWhatsAppNumber("447700900123")).toBe("+447700900123");
  });
});
