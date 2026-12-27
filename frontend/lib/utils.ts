export { cn } from "cn";

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const medium = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium" });

/** A date from the API: "27 Dec 2026". */
export function formatDate(date: string) {
  return medium.format(new Date(date));
}

/** A token count as people read it: 3100 -> "3.1K". */
export function formatTokens(count: number) {
  return compact.format(count);
}
