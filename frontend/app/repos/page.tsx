import type { Metadata } from "next";
import { Suspense } from "react";
import { ContourMap } from "@/components/contour-map";
import { Home } from "@/components/home";
import { RequireSignIn } from "@/components/sign-in";
import { TopBar } from "@/components/top-bar";

export const metadata: Metadata = { title: "Repositories, Code Atlas" };

// Two columns on a wide screen: this heading and Home's form on the left, Home's list on
// the right, over both rows. The second row takes the spare height, so a long list
// doesn't pull the heading and the form apart.
export default function Page() {
  return (
    <>
      <TopBar />
      {/* isolate: keeps the map behind this box, but in front of the page */}
      <div className="relative isolate flex-1">
        <ContourMap />
        <main className="mx-auto grid w-full max-w-6xl gap-x-8 gap-y-8 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:py-16">
          <div className="lg:col-span-5">
            <h1 className="text-[1.75rem] leading-8 font-semibold tracking-tight font-stretch-[90%]">
              Your repositories
            </h1>
            <p className="mt-3 max-w-md text-muted-foreground">
              Add one of yours from GitHub, or the URL of any public one. Then
              open it to ask.
            </p>
          </div>
          <Suspense>
            <RequireSignIn className="bg-background lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1 lg:self-start">
              <Home />
            </RequireSignIn>
          </Suspense>
        </main>
      </div>
    </>
  );
}
