import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const html = readFileSync("client/index.html", "utf8");

function runDocument(pathname: string) {
  function element(tagName: string) {
    const attributes = new Map<string, string>();
    return {
      tagName: tagName.toUpperCase(), style: {} as { cssText?: string }, textContent: "",
      children: [] as any[],
      setAttribute: (key: string, value: string) => attributes.set(key, value),
      getAttribute: (key: string) => attributes.get(key) ?? null,
      hasAttribute: (key: string) => attributes.has(key),
      removeAttribute: (key: string) => attributes.delete(key),
      appendChild(child: any) { this.children.push(child); },
    };
  }
  const root = element("div");
  const head = element("head");
  const documentElement = element("html");
  const listeners = new Map<string, ((event: any) => void)[]>();
  const timers: (() => void)[] = [];
  const register = vi.fn(() => Promise.resolve({ scope: "/" }));
  const context = {
    window: {
      location: { pathname },
      addEventListener(name: string, callback: (event: any) => void) {
        listeners.set(name, [...(listeners.get(name) ?? []), callback]);
      },
      setTimeout(callback: () => void) { timers.push(callback); },
    },
    navigator: { serviceWorker: { register } },
    document: { documentElement, head, getElementById: () => root, createElement: element },
    console: { log: vi.fn(), warn: vi.fn() },
  };
  for (const script of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (!/\bsrc=/.test(script[1])) runInNewContext(script[2], context);
  }
  return { root, head, documentElement, listeners, timers, register };
}

describe("Streamlabs overlay bootstrap", () => {
  it("chooses an overlay-only import before evaluating the full App or global CSS", () => {
    const main = readFileSync("client/src/main.tsx", "utf8");
    expect(main).not.toMatch(/^import .* from ["']\.\/App["']/m);
    expect(main).not.toMatch(/^import ["']\.\/index\.css["']/m);
    expect(main).toContain('await import("./pages/ReviewOverlayApp")');
    expect(main).toContain('Promise.all([import("./App"), import("./index.css")])');
    const overlay = readFileSync("client/src/pages/ReviewOverlayApp.tsx", "utf8");
    expect(overlay).toContain('<ReviewOverlay />');
    expect(overlay).toContain('lazy(() => import("./ReviewSoundboardAudio"))');
    expect(overlay).not.toMatch(/from ["'].*(?:App|ThemeContext|AudioPlayerContext|MusicReview|CookUpStream)["']/);
  });

  it("shows a transparent connection card before React and never loads site utilities/telemetry/PWA on visual sources", () => {
    const { root, head, documentElement, listeners, register } = runDocument("/broadcast/overlay");
    expect(documentElement.getAttribute("data-review-overlay")).toBe("true");
    expect(root.hasAttribute("data-overlay-bootstrap")).toBe(true);
    expect(root.children).toHaveLength(1);
    expect(root.children[0].textContent).toContain("Connecting to Murder Mitten");
    expect(root.children[0].style.cssText).toContain("background:rgba(");
    expect(head.children).toHaveLength(0);
    expect(listeners.has("load")).toBe(false);
    expect(register).not.toHaveBeenCalled();
  });

  it("explains script failures and stalled startup instead of leaving an invisible source", () => {
    const { root, listeners, timers } = runDocument("/broadcast/overlay");
    for (const onError of listeners.get("error") ?? []) onError({ target: { tagName: "SCRIPT" } });
    expect(root.children[0].textContent).toContain("Refresh the browser-source cache");
    root.children[0].textContent = "Connecting";
    timers[0]();
    expect(root.children[0].textContent).toContain("could not load");
  });

  it("does not overwrite a successfully mounted overlay with the bootstrap timeout", () => {
    const { root, timers } = runDocument("/broadcast/overlay/now-playing");
    root.removeAttribute("data-overlay-bootstrap");
    root.children[0].textContent = "Live review";
    timers[0]();
    expect(root.children[0].textContent).toBe("Live review");
  });

  it.each(["/broadcast/overlay/submissions", "/broadcast/overlay/soundboard-audio", "/broadcast/overlay/submissions/"])(
    "keeps intentionally invisible idle source %s free of the visual startup card", pathname => {
      const { root, head, documentElement } = runDocument(pathname);
      expect(documentElement.getAttribute("data-review-overlay")).toBe("true");
      expect(root.children).toHaveLength(0);
      expect(head.children).toHaveLength(0);
    }
  );

  it("shows the same transparent connecting card for a studio-session source", () => {
    const { root, documentElement, head } = runDocument("/broadcast/studio-overlay/42");
    expect(documentElement.getAttribute("data-studio-overlay")).toBe("true");
    expect(root.children).toHaveLength(1);
    expect(root.children[0].textContent).toContain("live studio session");
    expect(root.children[0].style.cssText).toContain("background:rgba(");
    expect(head.children).toHaveLength(0);
  });

  it("leaves ordinary site analytics and PWA registration available", () => {
    const { root, head, listeners } = runDocument("/");
    expect(root.children).toHaveLength(0);
    expect(head.children).toHaveLength(3); // utility, advertising, analytics
    expect(listeners.has("load")).toBe(true);
  });

  it("supplies an unlayered border-box reset and an explicit older-CEF production syntax target", () => {
    const css = readFileSync("client/src/pages/review-overlay.css", "utf8");
    expect(css).toMatch(/\.review-overlay-canvas \*::after\s*\{\s*box-sizing: border-box;/);
    expect(css.indexOf("box-sizing: border-box")).toBeLessThan(css.indexOf(".review-overlay-strip"));
    expect(css).toContain("min-height: 100vh;");
    expect(readFileSync("vite.config.ts", "utf8")).toContain('target: "chrome79"');
  });
});
