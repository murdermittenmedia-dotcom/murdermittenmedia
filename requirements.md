# Murder Mitten Media requirements

## Live studio session overlay

- The existing `GO LIVE` flow at `/live/go` remains the launch point for browser/OBS/Streamlabs studio sessions.
- A creator can optionally enter the recording artist's display name for each launch; it is stored on that session and does not overwrite the creator's profile name.
- Every active studio session exposes a transparent browser-source overlay link scoped to that session. The link is public, read-only, and does not require login.
- The overlay shows Murder Mitten Media branding, live/offline state, session title, the launch-specific artist name, and the current viewer count when available.
- The overlay must preserve transparency and remain isolated from the full site's RTC/audio/global CSS bundle so older embedded Chromium browser sources can render it.
- Existing Music Review overlay URLs, layouts, data sync, controls, and styling remain unchanged.
- A session overlay link is available to the broadcaster from the live session page with copy and open actions; the stream page also keeps the existing RTMP/LiveKit workflow.
- Artist-name and overlay additions must not change session ownership, gifts, stream ending, archive behavior, or the existing 7-day profile archive policy.
