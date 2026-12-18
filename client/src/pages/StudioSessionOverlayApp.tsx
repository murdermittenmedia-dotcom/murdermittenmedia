import { Component, type ErrorInfo, type ReactNode } from "react";
import StudioSessionOverlay from "./StudioSessionOverlay";

class StudioOverlayErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Studio overlay error]", error, info);
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="studio-overlay-canvas">
          <section className="studio-overlay-card" role="status">
            <span className="studio-overlay-kicker">Murder Mitten Media</span>
            <p className="studio-overlay-message">Studio overlay unavailable. Refresh this browser source.</p>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

/** Direct studio browser sources avoid the full site, RTC player, auth shell, and global CSS. */
export default function StudioSessionOverlayApp() {
  return (
    <StudioOverlayErrorBoundary>
      <StudioSessionOverlay />
    </StudioOverlayErrorBoundary>
  );
}
