# Code Atlas design

The look of the app: its rules, colours and wording. The classes for each component are in
`ui-registry.md`.

Source: `assets/` in the repo root (kept out of git). `Code Atlas - design.pdf` is the design
system; `Code Atlas design canvas.html` has all 18 screens, each in light and night. The numbered
black dots on the screens are review pins, not part of the design.

Status: built on 2026-12-27, and compared with the design in light, night and on a phone.

## The idea: a map

"Ask a repository anything. Get the file and the line." The repository is a territory, the
agent's search is a route, and a citation is a coordinate.

- **Territory:** contour lines, one summit per folder. Behind the landing hero, and without the
  folder names behind a new chat and the repositories page. Gone after the first question: never
  behind an answer. A box or a button on the map has its own background, so no line runs through it.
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
- **Focus:** every interactive element gets the 2px route ring, offset by 2px. It is set once, in
  `globals.css`. Text fields show it on their border instead.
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

`route`, `contour` and `literal` are ours; the rest are shadcn's own names. The values live in
`app/globals.css`, as `oklch()`. Measured contrast: text at least 4.9 to 1 in both themes, the edges
of controls at least 3 to 1.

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
- **Repositories:** the same `h-14` top bar, then `max-w-6xl` in two columns from `lg` up, 5 and 7
  of 12, like the landing's sections: heading, form and limits on the left, the list on the right.
  Below that, one column in the same order.
- **Chat:** `flex h-dvh`; messages `max-w-3xl`, bars `h-12`. The sidebar has, from the top: the logo
  and name, "All repositories", New chat, the chats, the theme switch. Its edge can be dragged from
  200 to 400px (256 at first), and the browser remembers the width.
- **New chat:** the message box in the middle, a heading above it and the example questions below.
  After the first question the box moves to the bottom.
- **Code viewer:** a column from `xl` up, 512px wide at first. Its edge can be dragged like the
  sidebar's, from 320 to 1200px, as long as 352px stay for the chat. Below `xl` it covers the chat,
  not the sidebar.
- **Phone:** the sidebar covers the page, with Close beside the logo.

## Screens

| Screen       | Path                    | States                                                                                                                                                                        |
| ------------ | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landing      | `/`                     | Hero with demo, "How it works" (three steps on a line), "How it finds the right lines" (the search as a drawing), "Why you can check every answer" (legend), "Limits", footer |
| Sign in      | a button, no page       | Default, hover, focus, "Opening GitHub…"; a failed one returns to `/?sign_in=failed`                                                                                          |
| Repositories | `/repos`                | List with every repo state, no repositories yet, error under the URL field                                                                                                    |
| Chat         | `/repos/<owner>/<name>` | New chat with example questions, running, answered with code viewer, stopped, failed, search limit, made-up citation                                                          |

## Wording

- Sentence case. No all-caps labels, no "A · B" strings, no arrows in button text.
- Steps: `Searching “login”…` while running, then `Searched “login”, 8 snippets`.
- Errors say what happened and what to do: "Can't reach the server. Check your connection, then try
  again."
- Empty states invite an action: "No repositories yet. Choose one of yours or paste a
  public GitHub URL."
- Limits: "12 of 20 questions left", never "today": each one comes back 24 hours after it was used.
- Repo states: Queued, Indexing, Paused, Ready, Failed, Cancelled.
- Repo actions: Cancel, Resume, Retry, Delete. "Cancel" only means "stop the indexing": a dialog
  closes with "Keep it".
- Delete a repo: "It leaves your list, and your chats about it are erased. This can't be undone."
- Delete a chat: "Delete this chat? Its questions and answers are erased. This can't be undone."
- Paused, above the chat: "Indexing paused. Answers may miss some code until it continues."
- Cancelled, above the chat: "Indexing cancelled. Resume it to search all of the code."
- Not indexed yet: the row is no link and says "You can ask when indexing is done." The chat page
  says "Still indexing. The chat opens here when it is done.", without a message box.
- New chat: "Ask anything about full-stack-fastapi-template", with the repository's own name, then
  "Answers cite the file and lines they came from."
- Search limit: "The search hit its limit, so this answer may be incomplete. Ask about one area to
  search it fully."
- Made-up citation: "One citation isn't in the code that was read, so that claim is unverified."

## Where we differ from the design

The design shows things the backend doesn't do.

| Design                                | Why not                                                   | We do                                 |
| ------------------------------------- | --------------------------------------------------------- | ------------------------------------- |
| "You can ask while it indexes"        | Only once it finishes or pauses                           | Leave the sentence out                |
| "Clones it"                           | We download an archive, without the git history           | "Downloads it"                        |
| "Indexing 1,240 of 3,580 files"       | No progress in the API                                    | Only "Indexing"                       |
| Reason for a failed repo              | No reason in the API                                      | Generic text, with Retry              |
| A failed repo isn't a link            | An older version of it may still work                     | A link once it was indexed before     |
| No paused state                       | Indexing pauses when the daily embedding quota is used up | "Paused" badge, a note above the chat |
| Uncited lines around the cited code   | The API sends only the cited lines                        | Only the cited lines                  |
| File name on a made-up citation       | The agent invented the label, so no file is known         | Only the label, struck through        |
| Half an answer after Stop             | The answer arrives in one piece                           | The steps, then "Stopped."            |
| No cancel, resume or delete           | Indexing can take days, and a list needs a way out        | Buttons in the row, a confirm box     |
| Only a URL field to add a repository  | Most people want to ask about their own code              | "Choose from GitHub" beside the field |
| No models or limits on the landing    | Visitors should know both before they sign in             | Two more sections                     |
| Repositories in one narrow column     | Mostly empty, and each row said only "Ready"              | Two columns, map, details in each row |
| New chat: small text, box at the end  | The page looked empty, and nothing said "Code Atlas"      | Map, heading and box in the middle    |
| Only a back arrow in the chat         | Easy to miss                                              | Logo and "All repositories"           |
| "Try again" reruns in place           | It asks again as a new message                            | Keep ours                             |
| No token counts                       | We show them per answer and per chat                      | Keep them, as small grey text         |
| "Try it on a public repo", signed out | Asking requires signing in                                | Opens `/repos`, which asks to sign in |
| Privacy link                          | No such page                                              | Leave it out                          |
| 14px text in fields                   | Safari on a phone zooms into them                         | 16px on a phone, 14px above that      |

## Logo

Two contour rings and a summit: `Logo` in `components/icons.tsx`, and `app/icon.svg` for the browser
tab. The name beside it: `text-[17px] font-semibold tracking-tight font-stretch-[90%]`.
