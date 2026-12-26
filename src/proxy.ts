import { NextResponse, type NextRequest } from "next/server";

/** Panel wie, o jaki adres chodziło, więc po zalogowaniu wraca dokładnie tam (np. do konkretnej rezerwacji). */
export function proxy(req: NextRequest) {
  const h = new Headers(req.headers);
  h.set("x-rz-path", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.next({ request: { headers: h } });
}
export const config = { matcher: "/panel/:path*" };
