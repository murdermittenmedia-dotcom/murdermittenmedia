import { trpc } from "@/lib/trpc";
import { UNAUTHED_ERR_MSG } from '@shared/const';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink, TRPCClientError } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import { getLoginUrl } from "./const";

const queryClient = new QueryClient();

const redirectToLoginIfUnauthorized = (error: unknown) => {
  if (!(error instanceof TRPCClientError)) return;
  if (typeof window === "undefined") return;
  if (window.location.pathname === "/broadcast/overlay" || window.location.pathname.startsWith("/broadcast/overlay/")) return;

  const isUnauthorized = error.message === UNAUTHED_ERR_MSG;

  if (!isUnauthorized) return;

  window.location.href = getLoginUrl();
};

queryClient.getQueryCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.query.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Query Error]", error);
  }
});

queryClient.getMutationCache().subscribe(event => {
  if (event.type === "updated" && event.action.type === "error") {
    const error = event.mutation.state.error;
    redirectToLoginIfUnauthorized(error);
    console.error("[API Mutation Error]", error);
  }
});

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

const isReviewOverlaySource = window.location.pathname === "/broadcast/overlay" ||
  window.location.pathname.startsWith("/broadcast/overlay/");
const isStudioSessionOverlaySource = window.location.pathname.startsWith("/broadcast/studio-overlay/");

async function startApp() {
  // Do not even evaluate the site's RTC/media/editorial dependencies in CEF.
  // A render-only branch inside App is too late to isolate their module startup.
  const { default: App } = isReviewOverlaySource
    ? await import("./pages/ReviewOverlayApp")
    : isStudioSessionOverlaySource
      ? await import("./pages/StudioSessionOverlayApp")
    : (await Promise.all([import("./App"), import("./index.css")]))[0];
  const root = document.getElementById("root")!;
  delete root.dataset.overlayBootstrap;
  createRoot(root).render(
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </trpc.Provider>
  );
}

void startApp().catch(error => {
  console.error("[App startup error]", error);
  const root = document.getElementById("root")!;
  if (isReviewOverlaySource || isStudioSessionOverlaySource) {
    // Keep the first-paint card if a module/asset fails before React can mount.
    const status = root.querySelector('[role="status"]');
    if (status) status.textContent = "Studio overlay could not load. Refresh the browser-source cache.";
  } else {
    root.textContent = "The page could not load. Please refresh.";
  }
});
