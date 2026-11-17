/**
 * Client import/export and contact helpers shared by the server and the
 * browser, so the import preview and the server agree on every rule.
 * Keep this file free of runtime dependencies.
 */

/* ------------------------------------------------------------------ CSV */

/** Parses CSV text (RFC 4180: quoted fields, "" escapes, CRLF or LF) into rows of cells. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const input = text.replace(/^﻿/, "");
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"' && cell.length === 0) {
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  // Drop fully blank lines (e.g. a trailing newline, or ",,,," rows from spreadsheets).
  return rows.filter(cells => cells.some(value => value.trim().length > 0));
}

/**
 * One CSV cell. Text that a spreadsheet would run as a formula (starting with
 * = + - @, tab or carriage return) gets a leading apostrophe, so a client's
 * check-in answer can't become a formula in the coach's spreadsheet.
 */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = typeof value === "string" ? value : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Undoes csvCell's formula guard when reading a file back ("'+44 7700…" -> "+44 7700…"). */
export function unguardCell(value: string): string {
  return /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

/** Rows to CSV text with CRLF line endings, as spreadsheets expect. */
export function toCsv(rows: unknown[][]): string {
  return rows.map(row => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/* --------------------------------------------------------------- phone */

/**
 * A phone number in international form ("+27821234567"), or an error. Spaces,
 * dashes, dots and brackets are ignored; a leading 00 counts as +. WhatsApp
 * links need the country code, so a number without one is refused.
 */
export function normalizePhone(input: string): { ok: true; value: string | null } | { ok: false; error: string } {
  const raw = input.trim();
  if (!raw) return { ok: true, value: null };
  let compact = raw.replace(/[\s().\-]/g, "");
  if (compact.startsWith("00")) compact = `+${compact.slice(2)}`;
  if (!/^\+\d+$/.test(compact)) {
    return { ok: false, error: "Phone: start with + and the country code, e.g. +44 7700 900123" };
  }
  const digits = compact.slice(1);
  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) {
    return { ok: false, error: "Phone: that doesn't look like a full international number (e.g. +44 7700 900123)" };
  }
  return { ok: true, value: compact };
}

/* ------------------------------------------------------------ WhatsApp */

/** The friendly check-in reminder the coach can send. */
export function checkInReminderText(clientName: string, checkInLink: string): string {
  const first = clientName.trim().split(/\s+/)[0] || clientName;
  return (
    `Hi ${first}, just a friendly reminder to fill in your weekly check-in when you have two minutes. ` +
    `It helps me plan your next week: ${checkInLink}`
  );
}

/** A wa.me link that opens WhatsApp with the message ready; the coach presses send. */
export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

/* -------------------------------------------------------- client import */

export const EXPERIENCE_LEVELS = ["Beginner", "Intermediate", "Advanced"] as const;
export const MAX_IMPORT_ROWS = 200;
export const DEFAULT_EQUIPMENT = "Not specified yet";

/** Columns in the downloadable template, in order. */
export const IMPORT_TEMPLATE_HEADER = [
  "name",
  "goal",
  "experience level",
  "sessions per week",
  "email",
  "phone",
  "equipment",
  "notes",
] as const;

export const IMPORT_TEMPLATE_ROWS = [
  ["Alex M.", "Build strength", "Beginner", "3", "", "", "Full gym", "Mild left knee pain on deep squats"],
  ["Priya K.", "Lose fat", "Intermediate", "4", "", "+44 7700 900123", "Home dumbbells", ""],
];

export type ImportField = "name" | "goal" | "experienceLevel" | "daysPerWeek" | "email" | "phone" | "equipment" | "injuriesNotes";

/** Header spellings we accept for each field (lower-case, spaces and punctuation ignored). */
const HEADER_ALIASES: Record<ImportField, string[]> = {
  name: ["name", "client", "clientname", "firstname", "initials"],
  goal: ["goal", "goals"],
  experienceLevel: ["experiencelevel", "experience", "level"],
  daysPerWeek: ["sessionsperweek", "daysperweek", "sessions", "days", "sessionsweek", "daysweek"],
  email: ["email", "emailaddress", "mail"],
  phone: ["phone", "phonenumber", "mobile", "whatsapp", "cell", "cellphone"],
  equipment: ["equipment", "gear"],
  injuriesNotes: ["notes", "note", "injuries", "injuriesnotes", "injury"],
};

const REQUIRED_FIELDS: ImportField[] = ["name", "goal", "experienceLevel", "daysPerWeek"];

const FIELD_LABEL: Record<ImportField, string> = {
  name: "name",
  goal: "goal",
  experienceLevel: "experience level",
  daysPerWeek: "sessions per week",
  email: "email",
  phone: "phone",
  equipment: "equipment",
  injuriesNotes: "notes",
};

export type ClientImportValues = {
  name: string;
  goal: string;
  experienceLevel: string;
  daysPerWeek: number;
  email: string;
  phone: string | null;
  equipment: string;
  injuriesNotes: string;
};

/** One CSV row as raw text per field: what the browser sends and the server re-checks. */
export type ClientImportRaw = Partial<Record<ImportField, string>>;

export type ClientImportRow = {
  /** Line in the file (the header is line 1). */
  line: number;
  raw: ClientImportRaw;
  values: ClientImportValues | null;
  errors: string[];
  warnings: string[];
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Checks one row; `values` is set only when there are no errors. */
export function validateClientRow(raw: ClientImportRaw, existingNames: string[] = []): Omit<ClientImportRow, "line" | "raw"> {
  const text = (field: ImportField) => (raw[field] ?? "").replace(/\s+/g, " ").trim();
  const errors: string[] = [];
  const warnings: string[] = [];

  const name = text("name");
  if (name.length < 2) errors.push("Name: at least 2 characters (a first name or initials is enough)");
  else if (name.length > 160) errors.push("Name: 160 characters at most");

  const goal = text("goal");
  if (goal.length < 2) errors.push("Goal: at least 2 characters");
  else if (goal.length > 160) errors.push("Goal: 160 characters at most");

  const level = EXPERIENCE_LEVELS.find(option => option.toLowerCase() === text("experienceLevel").toLowerCase());
  if (!level) errors.push("Experience level: Beginner, Intermediate or Advanced");

  const daysText = text("daysPerWeek");
  const days = Number(daysText);
  if (!/^\d+$/.test(daysText) || days < 1 || days > 7) errors.push("Sessions per week: a whole number from 1 to 7");

  const email = text("email");
  if (email && (!EMAIL.test(email) || email.length > 320)) errors.push("Email: not a valid address (or leave it empty)");

  const phone = normalizePhone(text("phone"));
  if (!phone.ok) errors.push(phone.error);

  const equipment = text("equipment") || DEFAULT_EQUIPMENT;
  if (equipment.length > 255) errors.push("Equipment: 255 characters at most");

  const injuriesNotes = (raw.injuriesNotes ?? "").trim();
  if (injuriesNotes.length > 1000) errors.push("Notes: 1000 characters at most");

  if (name && existingNames.some(existing => existing.trim().toLowerCase() === name.toLowerCase())) {
    warnings.push("A client with this name is already on your roster");
  }

  if (errors.length > 0 || !level || !phone.ok) return { values: null, errors, warnings };
  return {
    values: { name, goal, experienceLevel: level, daysPerWeek: days, email, phone: phone.value, equipment, injuriesNotes },
    errors,
    warnings,
  };
}

function headerKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z]/g, "");
}

/**
 * Reads a whole CSV file for the import preview: maps the header row to fields,
 * then checks every row. `fileErrors` are problems with the file itself.
 */
export function readClientImport(
  csvText: string,
  existingNames: string[] = []
): { fileErrors: string[]; rows: ClientImportRow[]; unknownColumns: string[] } {
  const table = parseCsv(csvText);
  if (table.length === 0) return { fileErrors: ["The file is empty."], rows: [], unknownColumns: [] };

  const header = table[0];
  const columns = new Map<number, ImportField>();
  const unknownColumns: string[] = [];
  header.forEach((cell, index) => {
    const key = headerKey(cell);
    const field = (Object.keys(HEADER_ALIASES) as ImportField[]).find(candidate => HEADER_ALIASES[candidate].includes(key));
    if (field && ![...columns.values()].includes(field)) columns.set(index, field);
    else if (cell.trim()) unknownColumns.push(cell.trim());
  });

  const missing = REQUIRED_FIELDS.filter(field => ![...columns.values()].includes(field));
  const fileErrors: string[] = [];
  if (missing.length > 0) {
    fileErrors.push(
      `Missing column${missing.length === 1 ? "" : "s"}: ${missing.map(field => FIELD_LABEL[field]).join(", ")}. Download the template to see the layout.`
    );
  }
  const body = table.slice(1);
  if (body.length === 0) fileErrors.push("There are no client rows under the header.");
  if (body.length > MAX_IMPORT_ROWS) fileErrors.push(`That's ${body.length} rows; import up to ${MAX_IMPORT_ROWS} at a time.`);
  if (fileErrors.length > 0) return { fileErrors, rows: [], unknownColumns };

  const earlier: string[] = [];
  const rows = body.map((cells, index) => {
    const raw: ClientImportRaw = {};
    columns.forEach((field, column) => {
      raw[field] = unguardCell(cells[column] ?? "");
    });
    const checked = validateClientRow(raw, existingNames);
    if (checked.values) {
      const name = checked.values.name.toLowerCase();
      if (earlier.includes(name)) checked.warnings.push("Same name as an earlier row in this file");
      earlier.push(name);
    }
    return { line: index + 2, raw, ...checked };
  });
  return { fileErrors, rows, unknownColumns };
}
