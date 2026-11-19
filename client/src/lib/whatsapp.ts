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

/** The message that goes with a program link: short, with the link on its own line so WhatsApp previews it. */
export function programMessage(clientName: string, title: string, link: string): string {
  const firstName = clientName.trim().split(/\s+/)[0] || "there";
  return `Hi ${firstName}, here's your training program: "${title.trim()}". Open it any time on your phone:\n${link}`;
}
