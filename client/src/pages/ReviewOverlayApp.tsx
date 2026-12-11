import { lazy, Suspense } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import { REVIEW_SOURCE_PATHS } from "@shared/review-studio";
import ReviewOverlay from "./ReviewOverlay";

const SoundboardAudio = lazy(() => import("./ReviewSoundboardAudio"));

/** Direct browser sources never import App, global CSS, login or RTC players. */
export default function ReviewOverlayApp() {
  const isAudio = window.location.pathname.replace(/\/$/, "") === REVIEW_SOURCE_PATHS.soundboard;
  return (
    <ErrorBoundary fallback={
      <main className="review-overlay-canvas">
        <div className="review-overlay-panel" role="status">
          Review overlay unavailable. Refresh this browser source.
        </div>
      </main>
    }>
      {isAudio ? <Suspense fallback={null}><SoundboardAudio /></Suspense> : <ReviewOverlay />}
    </ErrorBoundary>
  );
}
