# Code Atlas design

The target look of the app: rules, colours, wording and build order. The classes for each
component are in `ui-registry.md`, under "Target design".

Source: `assets/` in the repo root (kept out of git). `Code Atlas - design.pdf` is the design
system; `Code Atlas design canvas.html` has all 18 screens, each in light and night. The numbered
black dots on the screens are review pins, not part of the design.

Status: not built yet.

## The idea: a map

"Ask a repository anything. Get the file and the line." The repository is a territory, the
agent's search is a route, and a citation is a coordinate.

- **Territory:** contour lines, one summit per folder. Only behind the landing hero, never in the
  app.
- **Route:** the agent's steps as a line. Solid dot: done. Hollow ring: working. Diamond: the
  answer.
- **Coordinate:** a citation, always the same two-cell tag: `auth.service.ts │ 42–58`. It
  replaces the `c1` chips.

## Rules

- **Magenta (`route`) has four uses:** the route, the open citation, its cited lines, and keyboard
  focus. Never buttons, links, badges, icons or decoration.
- **Depth comes from paper against sheet** (`background` against `card`). No shadows, gradients or
  glows.
- **Mono means real code:** JetBrains Mono only for code, paths and coordinates.
- **Three radii, by role:** `rounded-sm` (2px) marks, `rounded-lg` (6px) controls, `rounded-xl`
  (10px) containers.
- **Tokens only.** No hex and no `gray-500` in components, and no `dark:` classes: a theme is only
  a second set of values. In SVG use `var(--route)`, not `var(--color-route)`.
- **Errors never rely on colour alone:** always an icon or a dashed edge too.
- **Focus:** every interactive element gets the 2px route ring, offset by 2px.
- **Motion:** one sequence, the landing hero, once on load. In the app only state moves: the live
  step pulses, spinners turn. With `prefers-reduced-motion`, the hero shows its last frame.

## Colours

| Token              | Light     | Night     | For                                          |
| ------------------ | --------- | --------- | -------------------------------------------- |
| `background`       | `#f3f5f2` | `#070b12` | Every page                                   |
| `card`, `popover`  | `#fafbf9` | `#0e141f` | Code viewer, message box, menus, coordinates |
| `foreground`       | `#121a17` | `#edf1f7` | Text; also `primary` (buttons)               |
| `muted-foreground` | `#5b6661` | `#94a2b8` | Secondary text, steps, line numbers          |
| `muted`            | `#e6eae6` | `#172030` | Question bubble, inline code, hover, current |
| `border`           | `#d5dbd6` | `#1d2738` | Lines between things                         |
| `input`            | `#848f89` | `#56657e` | Edges of inputs, outline buttons, badges     |
| `route`, `ring`    | `#c2187f` | `#ff4fa6` | See the magenta rule                         |
| `contour`          | `#bcc5bf` | `#243149` | Every fourth contour line                    |
| `destructive`      | `#8f1d14` | `#ff8a7a` | Errors                                       |
| `literal`          | `#2c6a4b` | `#7ed8a9` | Strings and numbers in code                  |

`route`, `contour` and `literal` are new; the rest are shadcn's own names. For `globals.css`:

```css
:root {
  --radius: 0.375rem;
  --background: oklch(0.968 0.004 134.8);
  --foreground: oklch(0.209 0.013 170.1);
  --card: oklch(0.987 0.003 128.5);
  --card-foreground: var(--foreground);
  --popover: var(--card);
  --popover-foreground: var(--foreground);
  --primary: var(--foreground);
  --primary-foreground: var(--background);
  --secondary: var(--muted);
  --secondary-foreground: var(--foreground);
  --muted: oklch(0.933 0.007 145.5);
  --muted-foreground: oklch(0.499 0.016 166.7);
  --accent: var(--muted);
  --accent-foreground: var(--foreground);
  --destructive: oklch(0.425 0.151 29.4);
  --border: oklch(0.885 0.009 150.7);
  --input: oklch(0.639 0.016 162.2);
  --ring: var(--route);
  --route: oklch(0.543 0.214 350.8);
  --contour: oklch(0.815 0.013 156.9);
  --literal: oklch(0.474 0.082 159.1);
}
.dark {
  --background: oklch(0.149 0.017 259.9);
  --foreground: oklch(0.957 0.009 258.3);
  --card: oklch(0.191 0.024 262.2);
  --muted: oklch(0.243 0.033 261.6);
  --muted-foreground: oklch(0.709 0.036 259.4);
  --destructive: oklch(0.758 0.145 29);
  --border: oklch(0.272 0.035 260.8);
  --input: oklch(0.504 0.044 260.6);
  --route: oklch(0.696 0.224 354.2);
  --contour: oklch(0.313 0.047 262.2);
  --literal: oklch(0.813 0.11 159.8);
}
/* In @theme inline, besides the --color-* lines */
--font-sans: var(--font-instrument-sans);
--font-mono: var(--font-jetbrains-mono);
--radius-sm: calc(var(--radius) - 4px);
--radius-md: calc(var(--radius) - 2px);
--radius-lg: var(--radius);
--radius-xl: calc(var(--radius) + 4px);
--color-route: var(--route);
--color-contour: var(--contour);
--color-literal: var(--literal);
```

Keep the existing `@import "shadcn/tailwind.css"`; the design's own snippet leaves it out.

**Code colours:** mostly ink. Keywords weight 600, strings and numbers `literal`, comments
`muted-foreground` italic, punctuation `muted-foreground`. Magenta in code means only "cited".

## Type

`Instrument_Sans` with `axes: ["wdth"]` (without it, `font-stretch-*` does nothing) and
`JetBrains_Mono`, both from `next/font/google`.

| Style      | Classes                                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| Display    | `text-[2.5rem] leading-[1.05] sm:text-[3.5rem] sm:leading-none font-semibold tracking-tight font-stretch-[85%]` |
| Heading    | `text-[1.75rem] leading-8 font-semibold tracking-tight font-stretch-[90%]`                                      |
| Lead       | `text-lg text-muted-foreground`                                                                                 |
| Title      | `text-lg font-semibold`                                                                                         |
| Answer     | `text-base leading-relaxed`                                                                                     |
| Interface  | `text-sm`, `font-medium` for names                                                                              |
| Small      | `text-xs font-medium`                                                                                           |
| Coordinate | `font-mono text-xs font-medium`                                                                                 |
| Code       | `font-mono text-[13px] leading-[22px]`                                                                          |

## Layout

- **Landing:** `mx-auto max-w-6xl px-6`, sections `py-16 lg:py-24`.
- **Home:** the same `h-14` top bar, then `mx-auto max-w-2xl px-4 py-12 sm:px-6`.
- **Chat:** `flex h-dvh`; sidebar `md:w-64`, messages `max-w-3xl`, bars `h-12`.
- **Code viewer:** a 32rem column from `xl` up; below that it covers the chat, not the sidebar.
- **Phone:** the sidebar covers the page, with Close at the top and a link to the repositories at
  the bottom.

## Screens

| Screen  | States                                                                                                               |
| ------- | -------------------------------------------------------------------------------------------------------------------- |
| Landing | Hero with demo, "How it works" (three steps on a line), "Why you can check every answer" (legend), footer            |
| Sign in | Default, hover, focus, "Opening GitHub…"                                                                             |
| Home    | List with every repo state, no repositories yet, error under the URL field                                           |
| Chat    | New chat with example questions, running, answered with code viewer, stopped, failed, search limit, made-up citation |

## Wording

- Sentence case. No all-caps labels, no "A · B" strings, no arrows in button text.
- Steps: `Searching “login”…` while running, then `Searched “login”, 8 snippets`.
- Errors say what happened and what to do: "Can't reach the server. Check your connection, then try
  again."
- Empty states invite an action: "No repositories yet. Paste a public GitHub URL above."
- Repo states: Queued, Indexing, Paused, Ready, Failed.
- Paused, above the chat: "Indexing paused. Answers may miss some code until it continues."
- New chat: "Ask anything about this repository. Answers cite the file and lines they came from."
- Search limit: "The search hit its limit, so this answer may be incomplete. Ask about one area to
  search it fully."
- Made-up citation: "One citation isn't in the code that was read, so that claim is unverified."

## Where we differ from the design

The design shows things the backend doesn't do. Suggested on 2026-12-24; change any row before its
screen is built.

| Design                                | Today                                | We do                         |
| ------------------------------------- | ------------------------------------ | ----------------------------- |
| "You can ask while it indexes"        | Only once it finishes or pauses      | Leave the sentence out        |
| "Indexing 1,240 of 3,580 files"       | No progress in the API               | Only "Indexing"               |
| Reason for a failed repo              | No reason in the API                 | Generic text, with Retry      |
| Uncited lines around the cited code   | The API sends only the cited lines   | Only the cited lines          |
| Half an answer after Stop             | The answer arrives in one piece      | The steps, then "Stopped."    |
| "Your repositories"                   | Repositories are shared by all users | "Repositories"                |
| "Try again" reruns in place           | It asks again as a new message       | Keep ours                     |
| No token counts                       | Shown per answer and per chat        | Keep them, as small grey text |
| "Try it on a public repo", signed out | Asking will require signing in       | Leave the button out          |
| Privacy link                          | No such page                         | Leave it out                  |

## Build order

1. Colours, fonts, theme switch (`next-themes`)
2. Top bar, user menu (shadcn `dropdown-menu`), home
3. Chat: coordinates, route steps, message box
4. Code viewer (`shiki`)
5. Landing page
6. Phone, keyboard and contrast check in both themes

Reuse shadcn's Button, Input, Textarea and Badge. Our own: Coordinate, RouteSteps, ThemeToggle,
the contour map and the logo.

## Logo

Two contour rings and a summit. The name beside it:
`text-[17px] font-semibold tracking-tight font-stretch-[90%]`.

```html
<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" class="size-6">
  <path
    d="M3.5 13.2c-.6-4.6 2.6-9 7.6-9.7 4.6-.6 8.9 2.2 9.4 6.6.6 4.9-2.9 9.6-8 10.1-4.5.5-8.4-2.4-9-7Z"
    stroke="currentColor"
    stroke-width="1.5"
  />
  <path
    d="M7.3 12.7c-.3-2.6 1.6-5 4.4-5.3 2.6-.3 4.8 1.3 5 3.7.3 2.7-1.7 5.1-4.6 5.4-2.5.2-4.6-1.4-4.8-3.8Z"
    stroke="currentColor"
    stroke-width="1.5"
  />
  <circle cx="12.1" cy="11.9" r="1.9" class="fill-route" />
</svg>
```
