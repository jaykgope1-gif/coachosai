import { describe, expect, it } from "vitest";
import {
  IMPORT_TEMPLATE_HEADER,
  IMPORT_TEMPLATE_ROWS,
  checkInReminderText,
  csvCell,
  normalizePhone,
  parseCsv,
  readClientImport,
  toCsv,
  whatsappLink,
} from "@shared/clientData";

describe("CSV", () => {
  it("reads quotes, commas and line breaks inside quotes, CRLF, a BOM and blank lines", () => {
    const text = '﻿name,notes\r\n"Reid, Marcus","Said ""knee""\nis fine"\r\n\r\n,,\nAlex,\n';
    expect(parseCsv(text)).toEqual([
      ["name", "notes"],
      ["Reid, Marcus", 'Said "knee"\nis fine'],
      ["Alex", ""],
    ]);
  });

  it("round-trips what it writes", () => {
    const rows = [["a,b", 'say "hi"', "line\nbreak", 3, null]];
    expect(parseCsv(toCsv(rows))).toEqual([["a,b", 'say "hi"', "line\nbreak", "3", ""]]);
  });

  it("stops client text from running as a spreadsheet formula", () => {
    expect(csvCell("=HYPERLINK(\"http://evil\")")).toBe(`"'=HYPERLINK(""http://evil"")"`);
    for (const start of ["+1", "-2", "@cmd", "\tx"]) expect(csvCell(start).startsWith("'") || csvCell(start).startsWith(`"'`)).toBe(true);
    // Numbers stay numbers.
    expect(csvCell(-2.5)).toBe("-2.5");
  });

  it("a guarded phone number reads back as itself when re-imported", () => {
    const { rows } = readClientImport(toCsv([["name", "goal", "level", "sessions", "phone"], ["Alex", "Strength", "Beginner", "3", "+44 7700 900123"]]));
    expect(rows[0].values?.phone).toBe("+447700900123");
  });
});

describe("phone numbers", () => {
  it("accepts international numbers in any common format and stores them compactly", () => {
    expect(normalizePhone("+44 7700 900123")).toEqual({ ok: true, value: "+447700900123" });
    expect(normalizePhone("0027 (82) 123-4567")).toEqual({ ok: true, value: "+27821234567" });
    expect(normalizePhone("  ")).toEqual({ ok: true, value: null });
  });

  it("refuses numbers without a country code, with a plain reason", () => {
    expect(normalizePhone("082 123 4567")).toMatchObject({ ok: false, error: expect.stringMatching(/country code/) });
    expect(normalizePhone("+12")).toMatchObject({ ok: false });
    expect(normalizePhone("call me")).toMatchObject({ ok: false });
  });
});

describe("WhatsApp reminder", () => {
  it("is a friendly message with the check-in link, in a wa.me link that only opens WhatsApp", () => {
    const text = checkInReminderText("Sam Taylor", "https://app.example/check-in/abc");
    expect(text).toBe(
      "Hi Sam, just a friendly reminder to fill in your weekly check-in when you have two minutes. It helps me plan your next week: https://app.example/check-in/abc"
    );
    const link = whatsappLink("+447700900123", text);
    expect(link.startsWith("https://wa.me/447700900123?text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toBe(text);
  });
});

describe("client import", () => {
  const header = "Name,Goal,Experience Level,Sessions per week,Email,Phone,Notes";

  it("the template imports cleanly", () => {
    const result = readClientImport(toCsv([[...IMPORT_TEMPLATE_HEADER], ...IMPORT_TEMPLATE_ROWS]));
    expect(result.fileErrors).toEqual([]);
    expect(result.rows.every(row => row.values)).toBe(true);
    expect(result.rows[1].values).toMatchObject({ name: "Priya K.", experienceLevel: "Intermediate", daysPerWeek: 4, phone: "+447700900123", equipment: "Home dumbbells" });
    expect(result.rows[0].values).toMatchObject({ email: "", phone: null });
  });

  it("explains each problem per row and keeps the good rows", () => {
    const csv = [
      header,
      "Alex M.,Build strength,beginner,3,,,",
      "J,Lose fat,Expert,9,not-an-email,082 123,",
      "Priya K.,Get fitter,Advanced,4,priya@example.com,+44 7700 900123,Knee",
    ].join("\n");
    const { rows } = readClientImport(csv);
    expect(rows.map(row => [row.line, Boolean(row.values)])).toEqual([
      [2, true],
      [3, false],
      [4, true],
    ]);
    expect(rows[0].values?.experienceLevel).toBe("Beginner");
    expect(rows[1].errors).toEqual([
      "Name: at least 2 characters (a first name or initials is enough)",
      "Experience level: Beginner, Intermediate or Advanced",
      "Sessions per week: a whole number from 1 to 7",
      "Email: not a valid address (or leave it empty)",
      "Phone: start with + and the country code, e.g. +44 7700 900123",
    ]);
  });

  it("never needs email or phone columns, and accepts other header spellings", () => {
    const { fileErrors, rows } = readClientImport("client,goals,level,days per week\nAlex,Strength,Intermediate,2\n");
    expect(fileErrors).toEqual([]);
    expect(rows[0].values).toMatchObject({ name: "Alex", email: "", phone: null, equipment: "Not specified yet", injuriesNotes: "" });
  });

  it("names missing columns, empty files and files that are too long", () => {
    expect(readClientImport("name,goal\nAlex,Strength").fileErrors[0]).toMatch(/Missing columns: experience level, sessions per week/);
    expect(readClientImport("").fileErrors).toEqual(["The file is empty."]);
    expect(readClientImport(`${header}\n`).fileErrors).toEqual(["There are no client rows under the header."]);
    const many = [header, ...Array.from({ length: 201 }, (_, i) => `C${i},Goal,Beginner,3,,,`)].join("\n");
    expect(readClientImport(many).fileErrors[0]).toMatch(/up to 200/);
  });

  it("warns about names already on the roster or repeated in the file, without blocking them", () => {
    const { rows } = readClientImport(`${header}\nAlex M.,a goal,Beginner,3,,,\nalex m.,b goal,Beginner,3,,,`, ["Alex M."]);
    expect(rows[0].warnings).toEqual(["A client with this name is already on your roster"]);
    expect(rows[1].warnings).toContain("Same name as an earlier row in this file");
    expect(rows.every(row => row.values)).toBe(true);
  });

  it("lists columns it ignores", () => {
    expect(readClientImport(`${header},Favourite colour\nAlex,Strength,Beginner,3,,,,Blue`).unknownColumns).toEqual(["Favourite colour"]);
  });
});
