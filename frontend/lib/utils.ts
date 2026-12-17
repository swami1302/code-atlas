export { cn } from "cn";

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** A token count as people read it: 3100 -> "3.1K". */
export function formatTokens(count: number) {
  return compact.format(count);
}
