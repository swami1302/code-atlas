"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useState, type ReactNode } from "react";

/** Try a failed query once more, but not a 401: api.ts already tried to renew the
 * access token, so only signing in helps. */
function retry(failures: number, error: Error) {
  return failures < 1 && !(isAxiosError(error) && error.status === 401);
}

// TanStack Query's cache, available to every page. In useState so it is created once
// per browser tab, not on every render.
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry } } }),
  );
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
