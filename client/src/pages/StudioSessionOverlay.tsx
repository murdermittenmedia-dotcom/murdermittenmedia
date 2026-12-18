import { Radio, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { parseStudioSessionOverlayId } from "@shared/studio-overlay";
import "./studio-session-overlay.css";

const LOGO = "/manus-storage/mmm_logo_8689da6b.png";

function OverlayMessage({ children }: { children: string }) {
  return (
    <main className="studio-overlay-canvas">
      <section className="studio-overlay-card" role="status">
        <span className="studio-overlay-kicker">Murder Mitten Media</span>
        <p className="studio-overlay-message">{children}</p>
      </section>
    </main>
  );
}

export default function StudioSessionOverlay() {
  const streamId = parseStudioSessionOverlayId(window.location.pathname);
  const stream = trpc.live.get.useQuery(
    { id: streamId ?? 0 },
    {
      enabled: streamId !== null,
      refetchInterval: 5_000,
      refetchIntervalInBackground: true,
      refetchOnReconnect: true,
    },
  );

  if (streamId === null) return <OverlayMessage>Studio session link is invalid.</OverlayMessage>;
  if (stream.isError) return <OverlayMessage>Studio session unavailable. Refresh the browser source.</OverlayMessage>;
  if (stream.isLoading || !stream.data) return <OverlayMessage>Connecting to the live studio session…</OverlayMessage>;

  const session = stream.data;
  const creatorName = session.streamer?.artistName || session.streamer?.name || "Murder Mitten artist";
  const artistName = session.artistName?.trim() || creatorName;
  const isLive = session.status === "live";

  return (
    <main className="studio-overlay-canvas" aria-label="Murder Mitten Media live studio session overlay">
      <section className="studio-overlay-card">
        <div className="studio-overlay-brand-row">
          <img src={LOGO} alt="Murder Mitten Media" width="34" height="34" />
          <span className="studio-overlay-brand">Murder Mitten <strong>Media</strong></span>
          <span className={`studio-overlay-status ${isLive ? "is-live" : "is-ended"}`}>
            <i aria-hidden="true" />
            {isLive ? "Live studio" : "Session ended"}
          </span>
        </div>
        <div className="studio-overlay-rule" />
        <div className="studio-overlay-kicker"><Radio aria-hidden="true" /> Recording artist</div>
        <h1 title={artistName}>{artistName}</h1>
        <p className="studio-overlay-session" title={session.title}>{session.title}</p>
        <div className="studio-overlay-meta">
          <span><Users aria-hidden="true" /> {Number(session.viewerCount ?? 0).toLocaleString()} watching</span>
          <span>{isLive ? "Broadcasting now" : "Replay unavailable"}</span>
        </div>
      </section>
    </main>
  );
}
