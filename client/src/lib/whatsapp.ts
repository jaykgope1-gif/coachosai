/**
 * A link that opens WhatsApp with the message typed in. With the client's
 * number (international digits) it opens their chat directly; without it,
 * the coach picks the contact. Works on phones and in WhatsApp Web/desktop.
 */
export function whatsAppShareLink(message: string, number?: string | null): string {
  const to = number && /^\d{8,15}$/.test(number) ? number : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(message.trim())}`;
}

/** The client's check-in link, added under a nudge when they've gone quiet. */
export function withCheckInLink(message: string, token: string, origin = window.location.origin): string {
  return `${message.trim()}\n\nThis week's check-in: ${origin}/check-in/${token}`;
}
