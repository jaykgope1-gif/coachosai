import { describe, expect, it } from "vitest";
import { whatsAppShareLink } from "./whatsapp";

describe("whatsAppShareLink", () => {
  it("encodes line breaks, emoji and & so the whole message arrives", () => {
    const link = whatsAppShareLink("  Hey Sipho!\nBox squats & rows this week 💪  ");
    expect(link.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(link.slice("https://wa.me/?text=".length))).toBe("Hey Sipho!\nBox squats & rows this week 💪");
    expect(link).not.toContain(" ");
  });
});
