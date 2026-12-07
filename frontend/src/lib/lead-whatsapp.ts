export interface LeadWhatsAppTarget {
  fullName?: string | null;
  phone?: string | null;
  projectName?: string | null;
}

/**
 * Normalizes a lead phone number for https://wa.me/<digits>:
 * - Strips spaces, "+", dashes, parentheses and any non-digit symbols.
 * - Prepends "57" for 10-digit Colombian mobile numbers (3XXXXXXXXX) without duplicating "57".
 * - Returns null if missing or outside valid international E.164 digit length (10–15 digits).
 */
export function normalizeWhatsAppPhone(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits || /^0+$/.test(digits)) return null;

  if (/^3\d{9}$/.test(digits)) {
    return `57${digits}`;
  }

  if (digits.length < 10 || digits.length > 15) {
    return null;
  }

  return digits;
}

export function buildLeadWhatsAppMessage(
  fullName?: string | null,
  projectName?: string | null
): string {
  const cleanName = fullName?.trim() || 'cliente';
  const cleanProject = projectName?.trim() || 'nuestros proyectos inmobiliarios';
  return `Hola, ${cleanName}. Te saluda el equipo de Grupo AAA. Recibimos tu solicitud de información sobre ${cleanProject} y queremos ayudarte. ¿Qué información te gustaría conocer?`;
}

export function buildLeadWhatsAppUrl(lead: LeadWhatsAppTarget): string | null {
  const normalizedPhone = normalizeWhatsAppPhone(lead.phone);
  if (!normalizedPhone) return null;
  const message = buildLeadWhatsAppMessage(lead.fullName, lead.projectName);
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(message)}`;
}
