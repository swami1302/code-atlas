# UI registry

Visual patterns every new component should match. Colors are always shadcn tokens
(`bg-muted`, `text-destructive`, …), never hex values. Light theme only for now.

## Shared

| Property              | Class                                                        |
| --------------------- | ------------------------------------------------------------ |
| Text: primary         | `text-foreground` (inherited)                                |
| Text: secondary       | `text-muted-foreground`                                      |
| Text: error           | `text-sm text-destructive` with `role="alert"`               |
| Text: status, caption | `text-sm text-muted-foreground`                              |
| Border                | `border`, `border-b`, `border-t`, `border-l` (default color) |
| Radius                | `rounded-lg` for boxes, `rounded` for inline chips and code  |
| Page padding          | `px-4`                                                       |
| Shadow                | none                                                         |
| Loading               | `Loader2` from lucide, `size-4 animate-spin`                 |

### Page header bar

File: components/chat.tsx, components/code-viewer.tsx, components/chat-sidebar.tsx
Last updated: 2026-12-12

| Property     | Class                                         |
| ------------ | --------------------------------------------- |
| Border       | `border-b`                                    |
| Title        | `text-sm font-medium` (`font-mono` for paths) |
| Spacing      | `h-12 px-4`                                   |
| Icons, links | `text-muted-foreground hover:text-foreground` |

**Pattern notes:** `h-12` on every bar (chat, code viewer, chat sidebar), so they line up
side by side. Icon-only buttons in a bar: `Button size="icon" variant="ghost"` with an
`aria-label`.

### List with links

File: components/home.tsx (RepoList)
Last updated: 2026-12-08

| Property    | Class                                          |
| ----------- | ---------------------------------------------- |
| Border      | `divide-y border`                              |
| Radius      | `rounded-lg`                                   |
| Heading     | `text-sm font-medium`                          |
| Row         | `px-4 py-3 text-sm`                            |
| Hover       | `hover:bg-muted`                               |
| State badge | `Badge` `secondary`; `destructive` when failed |

### Chat message

File: components/chat-message.tsx, components/chat.tsx (chat total)
Last updated: 2026-12-17

| Property        | Class                                                            |
| --------------- | ---------------------------------------------------------------- |
| Question bubble | `rounded-lg bg-muted px-4 py-2`, right side                      |
| Answer          | no bubble, `leading-relaxed`                                     |
| Steps           | `text-sm text-muted-foreground`, `gap-1`                         |
| Step icons      | `Loader2` running, `Check` done, `Minus` cut off                 |
| Answer notes    | `text-sm text-muted-foreground` (limit hit, token count)         |
| Chat total      | under the input: `mt-2 text-right text-sm text-muted-foreground` |
| Spacing         | `gap-3` in a message, `gap-8` between messages                   |

**Pattern notes:** everything said about an answer (the limit warning, "3.1K tokens")
is a caption line below it, never a badge. Token counts use `formatTokens`
(lib/utils.ts) for the short form, with the exact numbers in a `title` on hover.

### Citation chip

File: components/answer-text.tsx
Last updated: 2026-12-08

| Property | Class                                                          |
| -------- | -------------------------------------------------------------- |
| Base     | `rounded bg-muted mx-0.5 px-1.5 py-0.5 font-mono text-xs`      |
| Hover    | `hover:bg-primary hover:text-primary-foreground`               |
| Selected | `aria-pressed:bg-primary aria-pressed:text-primary-foreground` |
| Made up  | `bg-destructive/10 text-destructive line-through`              |

### Code

File: components/code-viewer.tsx, components/answer-text.tsx
Last updated: 2026-12-08

| Property     | Class                                    |
| ------------ | ---------------------------------------- |
| Text         | `font-mono text-sm`                      |
| Inline       | `rounded bg-muted px-1`                  |
| Block        | `rounded-lg bg-muted p-3`                |
| Line numbers | `text-muted-foreground pr-4 select-none` |

### Side panel

File: components/chat-sidebar.tsx, components/code-viewer.tsx
Last updated: 2026-12-12

| Property   | Class                                                         |
| ---------- | ------------------------------------------------------------- |
| Background | `bg-background`                                               |
| Border     | `md:border-r` (left panel), `md:border-l` (right panel)       |
| Phone      | covers the page: `fixed inset-0`, `z-20` sidebar, `z-10` code |
| Header     | Page header bar (`h-12 border-b px-4`)                        |
| Shadow     | none                                                          |

**Pattern notes:** beside the chat from `md` up; on a phone it covers the chat and
has a ghost icon `X` button (`md:hidden`) to close it.

### Nav list (chat sidebar)

File: components/chat-sidebar.tsx
Last updated: 2026-12-12

| Property       | Class                                                       |
| -------------- | ----------------------------------------------------------- |
| Container      | `p-2 text-sm`, items `gap-1`                                |
| Item           | `block truncate rounded-lg px-3 py-2`                       |
| Hover          | `hover:bg-muted`                                            |
| Current item   | `aria-current="page"` → `bg-muted font-medium`              |
| Empty, status  | `p-2 text-muted-foreground`; error `p-2 text-destructive`   |
| Primary action | `Link` styled with `buttonVariants({ variant: "outline" })` |

**Pattern notes:** the current item is marked with `aria-current`, not a class toggle,
so screen readers also know which chat is open. Unlike the boxed "List with links" on
the home page (`divide-y border`), a nav list has no borders.
