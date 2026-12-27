"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { useMutation } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import { useState } from "react";
import { ErrorText } from "@/components/error-text";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/api";

/** A delete button, and the question it asks first. What it deletes should disappear in
 * onDeleted, and this button and its box with it. */
export function ConfirmDelete({
  name, // of the thing to delete: a screen reader hears it on the button
  question,
  consequence,
  onDelete,
  onDeleted,
  className,
}: {
  name: string;
  question: string;
  consequence: string;
  onDelete: () => Promise<void>;
  onDeleted: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const remove = useMutation({ mutationFn: onDelete, onSuccess: onDeleted });

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        remove.reset(); // each opening starts without the last error
      }}
    >
      <AlertDialog.Trigger
        render={
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Delete ${name}`}
            title="Delete"
            className={className}
          />
        }
      >
        <Trash2 />
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-30 bg-background/80" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-30 w-[calc(100%-2rem)] max-w-md -translate-1/2 rounded-xl border bg-popover p-4 text-sm text-popover-foreground outline-none">
          <AlertDialog.Title className="text-lg font-semibold wrap-anywhere">
            {question}
          </AlertDialog.Title>
          <AlertDialog.Description className="mt-1 text-muted-foreground">
            {consequence} This can&apos;t be undone.
          </AlertDialog.Description>
          {remove.isError && (
            <ErrorText className="mt-3">{errorMessage(remove.error)}</ErrorText>
          )}
          <div className="mt-4 flex justify-end gap-2">
            {/* Not "Cancel": in the list of repos, that stops the indexing */}
            <AlertDialog.Close render={<Button variant="outline" />}>
              Keep it
            </AlertDialog.Close>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending && <Loader2 className="animate-spin" />}
              Delete
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
