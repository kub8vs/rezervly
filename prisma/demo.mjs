// Firma demo do pokazów (30.12): node --env-file=.env prisma/demo.mjs
// Hasło szefa podajesz w DEMO_PASSWORD (nie trzymamy haseł w repo).
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const pass = process.env.DEMO_PASSWORD;
const email = process.env.DEMO_EMAIL || "demo@rezervly.pl";
if (!pass || pass.length < 8) throw new Error("Ustaw DEMO_PASSWORD (min. 8 znaków)");
const slug = process.env.DEMO_SLUG || "demo";
const day = (o, c) => ({ open: o, close: c });
const hours = [day("10:00", "20:00"), day("14:00", "22:00"), day("14:00", "22:00"), day("14:00", "22:00"), day("14:00", "22:00"), day("14:00", "23:00"), day("10:00", "23:00")];

const exists = await prisma.business.findUnique({ where: { slug } });
if (exists) {
  console.log(`Firma ${slug} już jest.`);
} else {
  const b = await prisma.business.create({
    data: {
      slug, name: "Rezervly Demo Simracing", industry: "gaming", email, phone: "600 100 200", address: "ul. Przykładowa 1, Warszawa",
      hours, slotStepMin: 15, bufferMin: 10, resourceLabel: "Symulator", setupDone: true, payMode: "BOTH", accent: "#101820",
      resources: { create: ["Formuła 1", "Ruchomy 6DOF", "BMW M4", "Nissan 370Z"].map((name, sort) => ({ name, sort })) },
      services: { create: [
        { name: "15 minut", durationMin: 15, price: 4000, breakAfterMin: 5, sort: 0 },
        { name: "30 minut", durationMin: 30, price: 7000, breakAfterMin: 10, sort: 1 },
        { name: "60 minut", durationMin: 60, price: 12000, breakAfterMin: 10, sort: 2 },
        { name: "120 minut", durationMin: 120, price: 22000, breakAfterMin: 15, sort: 3 },
      ] },
      discountCodes: { create: [{ code: "DEMO10", percent: 10 }] },
      users: { create: [{ email, passwordHash: await bcrypt.hash(pass, 10), name: "Szef", role: "OWNER" }] },
    },
  });
  console.log(`Gotowe: /r/${b.slug}, logowanie ${email}`);
}
await prisma.$disconnect();
