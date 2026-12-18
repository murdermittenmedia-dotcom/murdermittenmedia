# Murder Mitten Media architecture

## Existing application

React 19/Vite serves the client, Express/tRPC serves the application API, Drizzle/MySQL stores durable data, and LiveKit powers browser/RTMP live rooms. The current repository and route structure remain canonical.

## Live studio overlay extension

The live studio overlay uses the existing `liveStreams` record as its source of truth. A nullable session-level `artistName` is written at `live.create` time and returned by the public `live.get`/`live.list` queries. The overlay route is `/broadcast/studio-overlay/:id` and polls the existing public stream query; no new realtime channel or audio player is needed for a read-only metadata source.

The bootstrap detects studio-overlay paths before importing the main application. `StudioSessionOverlayApp` imports only the tRPC client, React, and a dedicated unlayered stylesheet. It never imports LiveKit, the full App, global Tailwind CSS, auth redirects, or the site's audio shell. HTML and root backgrounds are transparent before first paint for OBS, Streamlabs, and TikTok Studio browser sources.

The broadcaster UI keeps the existing `GO LIVE` entry point, adds one optional artist-name field, and presents the scoped overlay URL on the active session page. The field can be edited with the existing stream settings permissions without changing profile identity.

## Visual direction

- **Design movement:** broadcast lower-third meets late-night Detroit studio control room.
- **Core principles:** transparent by default, high contrast, compact hierarchy, readable at a glance.
- **Color philosophy:** near-black translucent surfaces let the stream remain visible, while Murder Mitten red marks live state and action.
- **Layout paradigm:** a compact right-aligned vertical card designed for browser-source framing rather than a page-sized panel.
- **Signature elements:** red live dot, thin red edge accent, uppercase Anton headlines, and a small MMM wordmark.
- **Interaction philosophy:** the overlay is display-only; all controls live on the authenticated session page.
- **Typography:** Anton for display labels and DM Sans for metadata.
- **Brand essence:** a hard-edged Michigan media room that makes live sessions legible on any stream.
