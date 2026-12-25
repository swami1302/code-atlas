"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { errorMessage, getMe, SIGN_IN_URL, signOut } from "@/lib/api";
import { QUERY_GET_ME } from "@/lib/query.constant";
import { cn } from "@/lib/utils";

/** The sign-in button, or who is signed in and a sign-out button. */
export function Account() {
  const me = useQuery({ queryKey: [QUERY_GET_ME], queryFn: getMe });
  // The backend sends a failed or cancelled sign-in back to /?sign_in=failed
  const failed = useSearchParams().get("sign_in") === "failed";

  const leave = useMutation({
    mutationFn: signOut,
    // A full page load empties the memory, so the next person to sign in here can't
    // see this user's cached chats
    onSuccess: () => window.location.reload(),
  });

  // undefined: still loading, or no answer from the backend
  if (me.data === undefined) return null;

  if (me.data === null) {
    return (
      <div className="flex shrink-0 flex-col items-end gap-2">
        <a
          href={SIGN_IN_URL}
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          Sign in with GitHub
        </a>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            Sign-in failed. Try again.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex shrink-0 flex-col items-end gap-2">
      <div className="flex items-center gap-2 text-sm">
        {/* unoptimized: loaded from GitHub as it is, not through our server */}
        <Image
          src={me.data.avatar_url}
          alt=""
          width={24}
          height={24}
          unoptimized
          className="rounded-full"
        />
        {me.data.username}
        <Button
          variant="ghost"
          disabled={leave.isPending}
          onClick={() => leave.mutate()}
        >
          Sign out
        </Button>
      </div>
      {leave.isError && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage(leave.error)}
        </p>
      )}
    </div>
  );
}
