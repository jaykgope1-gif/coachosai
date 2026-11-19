/**
 * WhatsApp numbers as coaches type them ("082 123 4567", "+27 82 123 4567",
 * "0027821234567") become international digits ("27821234567"), the form
 * wa.me links need. A South African number starting with 0 gets +27.
 * Plain functions: used by the server's input check and the forms.
 */
export type WhatsAppParse = { ok: true; number: string | null } | { ok: false; message: string };

export const WHATSAPP_INVALID_MESSAGE =
  "That WhatsApp number doesn't look right. Use the full number, e.g. 082 123 4567 or +44 7700 900123.";

export function parseWhatsAppNumber(input: string | null | undefined): WhatsAppParse {
  const raw = (input ?? "").trim();
  if (!raw) return { ok: true, number: null };
  if (/[^\d\s()+.-]/.test(raw)) return { ok: false, message: WHATSAPP_INVALID_MESSAGE };
  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) {
    // already international
  } else if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 10) {
    digits = `27${digits.slice(1)}`; // South African local number
  }
  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) {
    return { ok: false, message: WHATSAPP_INVALID_MESSAGE };
  }
  return { ok: true, number: digits };
}

/** "27821234567" -> "+27 82 123 4567"; other countries as "+<digits>". */
export function formatWhatsAppNumber(number: string): string {
  const sa = /^27(\d{2})(\d{3})(\d{4})$/.exec(number);
  return sa ? `+27 ${sa[1]} ${sa[2]} ${sa[3]}` : `+${number}`;
}
