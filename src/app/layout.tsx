import type { Metadata, Viewport } from "next";
import "./globals.css";


export const metadata: Metadata = {
  title: "Rezervly · rezerwacje i płatności w Twojej stronie",
  description: "Rezervly by The Domain: rezerwacje i płatności wbudowane w stronę Twojej firmy. Panel, bony, rabaty, raporty, SMS.",
  metadataBase: new URL(process.env.APP_URL || "http://localhost:3200"),
};
export const viewport: Viewport = { themeColor: "#101820", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
