import { Suspense } from "react";
import { Home } from "@/components/home";

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-4 py-16">
      <header>
        <h1 className="text-2xl font-semibold">Code Atlas</h1>
        <p className="text-muted-foreground">
          Ask questions about a GitHub repository. Every answer cites the code.
        </p>
      </header>
      <Suspense>
        <Home />
      </Suspense>
    </main>
  );
}
