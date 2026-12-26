import { cn } from "@/lib/utils";

// A place in the code, always drawn as the same two cells: file │ lines

const TAG =
  "group/c mx-0.5 inline-flex max-w-full items-stretch rounded-sm border align-[-3px] font-mono text-xs leading-4 font-medium whitespace-nowrap";
// Its lines are open in the code viewer
const OPEN =
  "data-[open=true]:border-route data-[open=true]:bg-route data-[open=true]:text-primary-foreground";

/** "42–58", or "42" for a single line. */
export function lineRange(start: number, end: number) {
  return start === end ? `${start}` : `${start}–${end}`;
}

function Cells({ path, lines }: { path: string; lines?: string }) {
  return (
    <>
      <span className="truncate px-1.5 py-px">{path.split("/").at(-1)}</span>
      {lines && (
        <span className="border-l px-1.5 py-px text-muted-foreground group-data-[open=true]/c:border-primary-foreground/40 group-data-[open=true]/c:text-primary-foreground">
          {lines}
        </span>
      )}
    </>
  );
}

/** Only shows a place: in a route step, and on the landing page. */
export function Coordinate({
  path,
  lines,
  open = false,
}: {
  path: string;
  lines?: string;
  open?: boolean;
}) {
  return (
    <span title={path} data-open={open} className={cn(TAG, OPEN, "bg-card")}>
      <Cells path={path} lines={lines} />
    </span>
  );
}

/** A citation in an answer: opens and closes its lines in the code viewer. */
export function CoordinateButton({
  path,
  lines,
  open,
  onClick,
}: {
  path: string;
  lines: string;
  open: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={`${path}:${lines}`}
      aria-pressed={open}
      data-open={open}
      onClick={onClick}
      className={cn(
        TAG,
        "cursor-pointer bg-card hover:border-input hover:bg-muted",
        OPEN,
      )}
    >
      <Cells path={path} lines={lines} />
    </button>
  );
}

/** A citation of code the agent never read. Struck through and dashed, so it can be
 * told apart without its colour. */
export function MadeUpCoordinate({
  file,
  lines,
}: {
  file: string;
  lines?: string;
}) {
  return (
    <span
      title="Not in the code that was read"
      className={cn(
        TAG,
        "border-dashed border-destructive text-destructive [&>*]:px-1.5 [&>*]:py-px [&>*]:line-through",
      )}
    >
      <span>{file}</span>
      {lines && (
        <span className="border-l border-dashed border-destructive">
          {lines}
        </span>
      )}
      <span className="sr-only"> (made up: not in the code that was read)</span>
    </span>
  );
}

/** The same place as a heading, with its folder. A long folder is cut, not the file. */
export function CoordinateTitle({
  path,
  lines,
}: {
  path: string;
  lines: string;
}) {
  const slash = path.lastIndexOf("/") + 1;
  return (
    <span
      title={`${path}:${lines}`}
      className="flex min-w-0 flex-1 items-stretch font-mono text-[13px] leading-5 font-medium"
    >
      <span className="min-w-0 truncate text-muted-foreground">
        {path.slice(0, slash)}
      </span>
      <span className="max-w-3/4 shrink-0 truncate">{path.slice(slash)}</span>
      <span className="ml-2 shrink-0 border-l pl-2 text-muted-foreground">
        {lines}
      </span>
    </span>
  );
}
