import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Lokalnie silnik Rezervly stoi na :3200 (npm run dev w katalogu głównym). Na Vercelu robi to vercel.json.
const target = process.env.ENGINE ?? "http://localhost:3200";
const proxy = Object.fromEntries(["/api", "/panel", "/_next", "/podglad", "/widget.js"].map((p) => [p, { target, changeOrigin: true }]));
export default defineConfig({
  plugins: [react()],
  server: { port: 5180, proxy },
  preview: { port: 5180, proxy },
});
