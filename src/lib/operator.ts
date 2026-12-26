import { currentUser } from "./auth";
import { isOperator } from "./orders";

/** Operator Rezervly (The Domain): zalogowany użytkownik z adresem na liście OPERATOR_EMAILS. */
export async function operator() {
  const u = await currentUser();
  if (!u) throw Object.assign(new Error("401"), { status: 401 });
  if (!isOperator(u.email)) throw Object.assign(new Error("To miejsce jest tylko dla zespołu Rezervly."), { status: 403, expose: true });
  return u;
}
