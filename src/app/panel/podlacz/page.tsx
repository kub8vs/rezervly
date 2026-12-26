import QRCode from "qrcode";
import { ConnectGuide } from "@/components/ConnectGuide";
import { requireUser } from "@/lib/auth";
import { appUrl } from "@/lib/notify";

export default async function Page() {
  const u = await requireUser("settings");
  const b = u.business;
  const url = appUrl();
  const qr = await QRCode.toDataURL(`${url}/r/${b.slug}`, { margin: 1, width: 440, color: { dark: "#111111", light: "#ffffff" } });
  return (
    <div style={{ maxWidth: 820 }}>
      <p className="mute" style={{ marginBottom: 28 }}>Trzy kroki, około 2 minut. Działa z każdą stroną.</p>
      <ConnectGuide slug={b.slug} appUrl={url} initialHost={b.connectedHost} qr={qr} />
    </div>
  );
}
