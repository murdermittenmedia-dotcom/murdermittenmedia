import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getStudioSessionOverlayPath, parseStudioSessionOverlayId } from "../shared/studio-overlay";

describe("live studio session overlay", () => {
  it("builds and parses a session-scoped public route", () => {
    const path = getStudioSessionOverlayPath(42);
    expect(path).toBe("/broadcast/studio-overlay/42");
    expect(parseStudioSessionOverlayId(path)).toBe(42);
    expect(parseStudioSessionOverlayId("/broadcast/studio-overlay/nope")).toBeNull();
  });

  it("accepts an optional artist name at launch and persists it on the live stream", () => {
    const router = readFileSync(resolve(process.cwd(), "server/routers.ts"), "utf8");
    expect(router).toContain("artistName: z.string().max(128).optional()");
    expect(router).toContain("artistName: input.artistName?.trim() || null");
  });

  it("keeps studio sources on the isolated startup path", () => {
    const main = readFileSync(resolve(process.cwd(), "client/src/main.tsx"), "utf8");
    const index = readFileSync(resolve(process.cwd(), "client/index.html"), "utf8");
    expect(main).toContain("/broadcast/studio-overlay/");
    expect(main).toContain("./pages/StudioSessionOverlayApp");
    expect(index).toContain("data-studio-overlay");
  });
});
