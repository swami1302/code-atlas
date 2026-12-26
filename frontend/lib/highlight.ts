import type { ThemedToken, ThemeRegistration } from "shiki";

// Mostly ink: weight for keywords, grey for punctuation and comments, green for strings
// and numbers. The colours are our own CSS variables, so one theme fits light and dark.
const THEME: ThemeRegistration = {
  name: "atlas",
  type: "light",
  fg: "var(--foreground)",
  bg: "transparent",
  settings: [
    { settings: { foreground: "var(--foreground)" } },
    {
      scope: ["punctuation", "meta.brace", "keyword.operator"],
      settings: { foreground: "var(--muted-foreground)", fontStyle: "" },
    },
    {
      scope: ["comment", "punctuation.definition.comment"],
      settings: { foreground: "var(--muted-foreground)", fontStyle: "italic" },
    },
    {
      scope: ["string", "constant.numeric", "punctuation.definition.string"],
      settings: { foreground: "var(--literal)" },
    },
    {
      scope: [
        "keyword",
        "storage",
        "variable.language",
        "constant.language",
        // Operators written as words: new, typeof, not, in
        "keyword.operator.new",
        "keyword.operator.expression",
        "keyword.operator.logical.python",
      ],
      settings: { foreground: "var(--foreground)", fontStyle: "bold" },
    },
  ],
};

/** The code's coloured pieces, line by line. Null for a language Shiki doesn't know. */
export async function highlight(
  code: string,
  path: string,
): Promise<ThemedToken[][] | null> {
  // Loaded on the first use: Shiki and its grammars are big
  const { bundledLanguages, codeToTokensBase } = await import("shiki");
  // "src/app.ts" -> "ts", "Dockerfile" -> "dockerfile"
  const lang = path.split(/[/.]/).at(-1)!.toLowerCase();
  if (!Object.hasOwn(bundledLanguages, lang)) return null;
  return codeToTokensBase(code, {
    lang: lang as keyof typeof bundledLanguages,
    theme: THEME,
  });
}
