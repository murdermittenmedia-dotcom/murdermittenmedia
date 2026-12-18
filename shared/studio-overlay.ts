export const STUDIO_SESSION_OVERLAY_PREFIX = "/broadcast/studio-overlay/";

export function getStudioSessionOverlayPath(streamId: number) {
  return `${STUDIO_SESSION_OVERLAY_PREFIX}${streamId}`;
}

export function parseStudioSessionOverlayId(pathname: string) {
  const match = pathname.match(/^\/broadcast\/studio-overlay\/(\d+)\/?$/);
  return match ? Number(match[1]) : null;
}
