// Statusy zgłoszeń (lejek Founding Partners). Ten sam system co zapytania i zamówienia, bez osobnego CRM.
export const LEAD_STATUSES = [
  ["NEW", "Nowe"],
  ["QUALIFIED", "Zakwalifikowane"],
  ["DEMO_DONE", "Po prezentacji"],
  ["OFFER_SENT", "Prywatna oferta wysłana"],
  ["PARTNER", "Partner (oferta przyjęta)"],
  ["ONBOARDING", "Wdrożenie"],
  ["ACTIVE", "Aktywny"],
  ["WAITLIST", "Lista oczekujących"],
  ["PAUSED", "Wstrzymane"],
  ["REJECTED", "Odrzucone"],
  ["CANCELLED", "Anulowane"],
] as const;
export const LEAD_LABEL: Record<string, string> = Object.fromEntries(LEAD_STATUSES);
