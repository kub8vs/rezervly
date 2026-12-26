import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

// Klucze integracji firm (Tpay, Fakturownia) trzymamy w bazie zaszyfrowane (AES-256-GCM).
// v2: klucz z INTEGRATIONS_KEY (oddzielony od sekretu sesji). v1: stary klucz z AUTH_SECRET, tylko do odczytu starych danych.
// Migracja: ustaw INTEGRATIONS_KEY, potem scripts/reseal.mjs przepisze v1 → v2. Zmiana AUTH_SECRET po migracji nie rusza kluczy.
const derive = (secret: string, salt: string) => createHash("sha256").update(salt + secret).digest();
const keyV1 = () => derive(process.env.AUTH_SECRET ?? "", "rezervly:");
const keyV2 = () => (process.env.INTEGRATIONS_KEY ? derive(process.env.INTEGRATIONS_KEY, "rezervly-int:") : null);

export function seal(plain: string) {
  const k2 = keyV2();
  const [v, key] = k2 ? ["v2", k2] : ["v1", keyV1()];
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `${v}.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${enc.toString("base64url")}`;
}

export function open(sealed?: string | null) {
  if (!sealed) return "";
  const [v, iv, tag, data] = sealed.split(".");
  const key = v === "v2" ? keyV2() : v === "v1" ? keyV1() : null;
  if (!key) return "";
  try {
    const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
  } catch {
    return "";
  }
}

/** Czy zaszyfrowana wartość wymaga przepisania na v2 (gdy INTEGRATIONS_KEY jest ustawiony). */
export const needsReseal = (sealed?: string | null) => !!sealed && !!keyV2() && sealed.startsWith("v1.");
