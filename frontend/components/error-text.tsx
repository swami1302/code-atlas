import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

/** An error message. Always with the icon: never colour alone. */
export function ErrorText({
  className,
  children,
  ...props
}: React.ComponentProps<"p">) {
  return (
    <p
      role="alert"
      className={cn(
        "flex items-start gap-1.5 text-sm text-destructive",
        className,
      )}
      {...props}
    >
      <CircleAlert className="mt-[3px] size-3.5 shrink-0" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </p>
  );
}
