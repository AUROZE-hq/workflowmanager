export class PhoneError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
    this.name = "PhoneError";
  }
}

export function normalizePhone(input) {
  if (input == null) return null;
  const raw = String(input).trim();
  if (!raw) return null;

  let digits = raw.replace(/\D/g, "");
  if (!digits) throw new PhoneError("Enter a valid phone number with country code, e.g. +94 77 123 4567.");

  if (digits.startsWith("0") && digits.length === 10) {
    digits = `94${digits.slice(1)}`;
  }

  if (digits.length < 10 || digits.length > 15) {
    throw new PhoneError("Phone number must include a country code. Sri Lankan mobiles use +94.");
  }

  if (digits.startsWith("94") && digits.length !== 11) {
    throw new PhoneError("Sri Lankan WhatsApp numbers should be +94 followed by 9 digits.");
  }

  return digits;
}

export function formatPhoneDisplay(digitsOrRaw) {
  const digits = String(digitsOrRaw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("94") && digits.length === 11) {
    return `+94 ${digits.slice(2, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return `+${digits}`;
}

export function whatsappUrl(digits, message) {
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
