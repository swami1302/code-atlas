"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { ThemeProvider } from "next-themes";
import { useState, type ReactNode } from "react";

/** Try a failed query once more, but not after a 401 or a 404: signed out and not found
 * are answers, and asking again gives the same one. */
function retry(failures: number, error: Error) {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  return failures < 1 && status !== 401 && status !== 404;
}

// next-themes puts a small script in the server's HTML that sets the theme before the
// first paint. In the browser it must not run again, and React warns about script tags
// it renders there, so there it is plain text.
const themeScript = {
  type: typeof window === "undefined" ? "text/javascript" : "text/plain",
};

// The theme, and TanStack Query's cache, for every page. The cache is in useState so it
// is created once per browser tab, not on every render.
export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry } } }),
  );
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      scriptProps={themeScript}
    >
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ThemeProvider>
  );
}
