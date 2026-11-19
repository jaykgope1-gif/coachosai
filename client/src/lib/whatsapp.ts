/**
 * A link that opens WhatsApp with the message typed in, ready for the coach
 * to pick the client and press send. Works on phones (the app) and computers
 * (WhatsApp Web or desktop). No phone number is needed or stored.
 */
export function whatsAppShareLink(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message.trim())}`;
}
