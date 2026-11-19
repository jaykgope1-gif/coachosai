import { describe, expect, it } from "vitest";
import { programMessage, whatsAppShareLink, withCheckInLink } from "./whatsapp";

describe("whatsAppShareLink", () => {
  it("encodes line breaks, emoji and & so the whole message arrives", () => {
    const link = whatsAppShareLink("  Hey Sipho!\nBox squats & rows this week 💪  ");
    expect(link.startsWith("https://wa.me/?text=")).toBe(true);
    expect(decodeURIComponent(link.slice("https://wa.me/?text=".length))).toBe("Hey Sipho!\nBox squats & rows this week 💪");
    expect(link).not.toContain(" ");
  });

  it("opens the client's own chat when their number is saved", () => {
    expect(whatsAppShareLink("Hi", "27821234567")).toBe("https://wa.me/27821234567?text=Hi");
  });

  it("ignores anything that isn't a stored international number", () => {
    expect(whatsAppShareLink("Hi", "082 123")).toBe("https://wa.me/?text=Hi");
    expect(whatsAppShareLink("Hi", null)).toBe("https://wa.me/?text=Hi");
  });
});

describe("withCheckInLink", () => {
  it("puts the client's own check-in link under the nudge", () => {
    expect(withCheckInLink("Miss you! Quick check-in?  ", "abc123", "https://coachos.example")).toBe(
      "Miss you! Quick check-in?\n\nThis week's check-in: https://coachos.example/check-in/abc123"
    );
  });
});

describe("programMessage", () => {
  it("greets the client by first name and puts the link on its own line", () => {
    expect(programMessage("Sipho D.", " Strength Base ", "https://coachos.example/program/tok")).toBe(
      'Hi Sipho, here\'s your training program: "Strength Base". Open it any time on your phone:\nhttps://coachos.example/program/tok'
    );
  });
});
