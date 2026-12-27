import type { Metadata } from "next";
import { Suspense } from "react";
import { Home } from "@/components/home";
import { RequireSignIn } from "@/components/sign-in";
import { TopBar } from "@/components/top-bar";

export const metadata: Metadata = { title: "Repositories, Code Atlas" };

export default function Page() {
  return (
    <>
      <TopBar />
      <main className="mx-auto w-full max-w-2xl px-4 py-12 sm:px-6">
        <h1 className="text-lg font-semibold">Your repositories</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Add one of yours from GitHub, or the URL of any public one.
        </p>
        <Suspense>
          <RequireSignIn className="mt-6">
            <Home />
          </RequireSignIn>
        </Suspense>
      </main>
    </>
  );
}
