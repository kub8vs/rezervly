import { currentUser } from "./auth";
import { can, type Area } from "./roles";

/** Dla API panelu: zalogowany użytkownik z dostępem do obszaru (domyślnie: ustawienia = tylko szef). */
export async function staff(area: Area = "settings") {
  const u = await currentUser();
  if (!u) throw Object.assign(new Error("401"), { status: 401 });
  if (!can(u.role, area)) throw Object.assign(new Error("Nie masz dostępu do tej funkcji."), { status: 403, expose: true });
  return u;
}
/** Zgodność wstecz: dawne owner() = ustawienia. */
export const owner = () => staff("settings");
