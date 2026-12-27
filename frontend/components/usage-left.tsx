"use client";

import { useQuery } from "@tanstack/react-query";
import { getUsage } from "@/lib/api";
import { QUERY_GET_USAGE } from "@/lib/query.constant";
import { cn } from "@/lib/utils";

/** What is left of the user's daily limits. Nothing while it loads or when it fails: the
 * page works without it, and the backend checks the limits anyway. */
export function UsageLeft() {
  const { data } = useQuery({
    queryKey: [QUERY_GET_USAGE],
    queryFn: getUsage,
  });
  if (!data) return null;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <ScaleBar
        used={data.questions}
        limit={data.questions_limit}
        what="questions"
      />
      <ScaleBar
        used={data.repos}
        limit={data.repos_limit}
        what="new repositories"
      />
      <p className="text-muted-foreground">
        Each one comes back 24 hours after you used it.
      </p>
    </div>
  );
}

/** Drawn like the scale on a map: one cell for each, filled while it is still left. */
function ScaleBar({
  used,
  limit,
  what,
}: {
  used: number;
  limit: number;
  what: string;
}) {
  const left = Math.max(0, limit - used); // the limit may have been lowered since
  return (
    <div>
      <p>
        <span className="font-medium">
          {left} of {limit}
        </span>{" "}
        {what} left
      </p>
      <div aria-hidden="true" className="mt-2 flex h-2 gap-0.5">
        {Array.from({ length: limit }, (_, i) => (
          <span
            key={i}
            className={cn(
              "flex-1 border",
              i < left
                ? "border-foreground bg-foreground"
                : "border-input bg-background",
            )}
          />
        ))}
      </div>
    </div>
  );
}
