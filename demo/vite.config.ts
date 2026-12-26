import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Lokalnie silnik Rezervly stoi na :3200 (npm run dev w katalogu głównym). Na Vercelu robi to vercel.json.
export default defineConfig({
  plugins: [react()],
  server: { port: 5180, proxy: { "/api": process.env.ENGINE ?? "http://localhost:3200" } },
  preview: { port: 5180, proxy: { "/api": process.env.ENGINE ?? "http://localhost:3200" } },
});
