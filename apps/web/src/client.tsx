import { RouterProvider } from "@tanstack/react-router";
import { hydrateStart } from "@tanstack/react-start/client";
import { StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";

type HydrationGuardWindow = Window & {
  __TSR_ABORT_HYDRATION__?: boolean;
};

void hydrateStart().then((router) => {
  if ((window as HydrationGuardWindow).__TSR_ABORT_HYDRATION__) {
    return;
  }
  hydrateRoot(
    document,
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
});
