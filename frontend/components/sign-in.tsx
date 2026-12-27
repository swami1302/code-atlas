"use client";

import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { ErrorText } from "@/components/error-text";
import { GithubIcon } from "@/components/icons";
import { buttonVariants } from "@/components/ui/button";
import { getMe, SIGN_IN_URL } from "@/lib/api";
import { QUERY_GET_ME } from "@/lib/query.constant";
import { cn } from "@/lib/utils";

/** A link, because the user has to visit GitHub's own page. "sm" is for the top bar. */
export function SignInButton({
  size = "default",
}: {
  size?: "sm" | "default" | "lg";
}) {
  const [opening, setOpening] = useState(false);

  // The browser's Back button can bring this page back exactly as it was left
  useEffect(() => {
    const reset = () => setOpening(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  const Icon = opening ? Loader2 : GithubIcon;
  return (
    <a
      href={SIGN_IN_URL}
      // Ctrl or Cmd opens a new tab and Shift a new window: this page stays. It can
      // still be clicked while opening, because Escape stops the browser's loading.
      onClick={(e) => setOpening(!e.ctrlKey && !e.metaKey && !e.shiftKey)}
      className={cn(
        buttonVariants({
          size,
          variant: size === "sm" ? "outline" : "default",
        }),
        opening && "opacity-60",
      )}
    >
      <Icon
        className={cn(
          size === "lg" && "size-[18px]",
          opening && "animate-spin",
        )}
      />
      {opening
        ? "Opening GitHub…"
        : size === "sm"
          ? "Sign in"
          : "Sign in with GitHub"}
    </a>
  );
}

/** The landing page's two buttons for a visitor. The second leads to the repositories
 * page, which says that asking needs a sign-in. */
export function VisitorActions() {
  return (
    <>
      <SignInButton size="lg" />
      <Link
        href="/repos"
        className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
      >
        Try it on a public repo
      </Link>
    </>
  );
}

/** The same two, or one button to the app for someone who is already signed in. */
export function HeroAction() {
  const me = useQuery({ queryKey: [QUERY_GET_ME], queryFn: getMe });
  // The backend sends a failed or cancelled sign-in back to /?sign_in=failed
  const failed = useSearchParams().get("sign_in") === "failed";

  if (me.data) {
    return (
      <Link href="/repos" className={cn(buttonVariants({ size: "lg" }))}>
        Open repositories
      </Link>
    );
  }
  return (
    <>
      <VisitorActions />
      {failed && (
        <ErrorText className="w-full">Sign-in failed. Try again.</ErrorText>
      )}
    </>
  );
}

/** Shows its children to a signed-in user, and a sign-in button to anyone else. When
 * the backend is down we can't tell: then the children show their own error. */
export function RequireSignIn({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const me = useQuery({ queryKey: [QUERY_GET_ME], queryFn: getMe });

  if (me.isPending) {
    return (
      <p className={cn("text-sm text-muted-foreground", className)}>Loading…</p>
    );
  }
  if (me.data === null) {
    return (
      <div
        className={cn(
          "flex flex-col items-center gap-4 rounded-xl border border-dashed border-input px-6 py-10 text-center text-sm",
          className,
        )}
      >
        <p>Sign in to add repositories and ask about them.</p>
        <SignInButton />
      </div>
    );
  }
  return children;
}
