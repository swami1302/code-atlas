import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Account } from "@/components/account";
import { Logo } from "@/components/icons";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

/** The bar on the landing page and the repositories page. */
export function TopBar({
  children, // links before the theme switch
  account, // shown until we know who is signed in
  className,
}: {
  children?: ReactNode;
  account?: ReactNode;
  className?: string;
}) {
  return (
    <header className="relative z-20 border-b bg-background">
      <div
        className={cn(
          "mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6",
          className,
        )}
      >
        <Link
          href="/"
          className="flex items-center gap-2 rounded-lg text-foreground"
        >
          <Logo />
          <span className="text-[17px] font-semibold tracking-tight font-stretch-[90%]">
            Code Atlas
          </span>
        </Link>
        <div className="flex items-center gap-2">
          {children}
          <ThemeToggle />
          <Suspense fallback={account}>
            <Account loading={account} />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
