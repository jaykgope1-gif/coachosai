import { parseWhatsAppNumber } from "@shared/whatsapp";
import { useId } from "react";

/** Optional WhatsApp number on the add/edit client forms, checked as the coach types. */
export function WhatsAppField({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const id = useId();
  const parsed = parseWhatsAppNumber(value);
  return (
    <div>
      <label className="label-caps" htmlFor={id}>
        WhatsApp number (optional)
      </label>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="off"
        maxLength={40}
        className="field mt-1.5"
        placeholder="e.g. 082 123 4567"
        value={value}
        onChange={event => onChange(event.target.value)}
        aria-invalid={!parsed.ok}
        aria-describedby={`${id}-hint`}
      />
      <p id={`${id}-hint`} className={parsed.ok ? "mt-1 text-xs text-soft" : "mt-1 text-xs text-danger"}>
        {parsed.ok
          ? "Lets the WhatsApp buttons open this client's chat. Never shown to the client or sent to the AI."
          : parsed.message}
      </p>
    </div>
  );
}
