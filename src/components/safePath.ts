/** Powrót po zalogowaniu: tylko adresy wewnątrz panelu, nigdy obca strona. */
export const safePath = (s?: string | null) => (s && /^\/panel(?:[/?#]|$)/.test(s) && !s.includes("//") && !s.includes("\\") && !/[\u0000-\u001f]/.test(s) ? s : null);
