"use client";

import { Menu } from "@base-ui/react/menu";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FolderGit2, LogOut } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { GithubIcon } from "@/components/icons";
import { SignInButton } from "@/components/sign-in";
import { errorMessage, getMe, signOut, type User } from "@/lib/api";
import { QUERY_GET_ME } from "@/lib/query.constant";
import { cn } from "@/lib/utils";

/** The top bar's right end: the sign-in button, or the signed-in user's menu. */
export function Account({ loading }: { loading?: ReactNode }) {
  const me = useQuery({ queryKey: [QUERY_GET_ME], queryFn: getMe });
  // undefined: still loading, or no answer from the backend
  if (me.data === undefined) return loading;
  if (me.data === null) return <SignInButton size="sm" />;
  return <UserMenu user={me.data} />;
}

// data-highlighted: the mouse or the arrow keys are on it
const ITEM =
  "flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 outline-none data-highlighted:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground";

function UserMenu({ user }: { user: User }) {
  const leave = useMutation({
    mutationFn: signOut,
    // A full page load empties the memory, so the next person to sign in here can't
    // see this user's cached chats
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    onSuccess: () => window.location.assign("/"),
  });

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`Account menu for ${user.username}`}
        className="flex cursor-pointer items-center gap-2 rounded-lg py-1 pr-1 pl-2 text-sm hover:bg-muted"
      >
        <span className="max-sm:hidden">{user.username}</span>
        <Avatar user={user} className="size-7" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={8} className="z-30">
          <Menu.Popup className="w-60 rounded-xl border bg-popover p-1 text-sm text-popover-foreground outline-none">
            <div className="flex items-center gap-3 px-2.5 py-2">
              <Avatar user={user} className="size-8" />
              <div className="min-w-0">
                <p className="truncate font-medium">{user.username}</p>
                <p className="truncate text-xs text-muted-foreground">
                  Signed in with GitHub
                </p>
              </div>
            </div>
            <Menu.Separator className="my-1 h-px bg-border" />
            <Menu.LinkItem
              closeOnClick
              render={<Link href="/repos" />}
              className={ITEM}
            >
              <FolderGit2 /> Repositories
            </Menu.LinkItem>
            <Menu.LinkItem
              closeOnClick
              href={`https://github.com/${user.username}`}
              target="_blank"
              rel="noopener noreferrer"
              className={ITEM}
            >
              <GithubIcon /> Profile on GitHub
            </Menu.LinkItem>
            <Menu.Separator className="my-1 h-px bg-border" />
            {/* Stays open: a failed sign-out is shown right here */}
            <Menu.Item
              closeOnClick={false}
              disabled={leave.isPending}
              onClick={() => leave.mutate()}
              className={ITEM}
            >
              <LogOut /> Sign out
            </Menu.Item>
            {leave.isError && (
              <p role="alert" className="px-2.5 py-1.5 text-destructive">
                {errorMessage(leave.error)}
              </p>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function Avatar({ user, className }: { user: User; className: string }) {
  return (
    // unoptimized: loaded from GitHub as it is, not through our server
    <Image
      src={user.avatar_url}
      alt=""
      width={32}
      height={32}
      unoptimized
      className={cn("rounded-full border bg-muted", className)}
    />
  );
}
