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

File: components/chat.tsx, components/code-viewer.tsx
Last updated: 2026-12-08

| Property     | Class                                         |
| ------------ | --------------------------------------------- |
| Border       | `border-b`                                    |
| Title        | `text-sm font-medium` (`font-mono` for paths) |
| Spacing      | `h-12 px-4`                                   |
| Icons, links | `text-muted-foreground hover:text-foreground` |

**Pattern notes:** `h-12` on both, so the bars line up side by side.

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

File: components/chat-message.tsx
Last updated: 2026-12-08

| Property        | Class                                            |
| --------------- | ------------------------------------------------ |
| Question bubble | `rounded-lg bg-muted px-4 py-2`, right side      |
| Answer          | no bubble, `leading-relaxed`                     |
| Steps           | `text-sm text-muted-foreground`, `gap-1`         |
| Step icons      | `Loader2` running, `Check` done, `Minus` cut off |
| Spacing         | `gap-3` in a message, `gap-8` between messages   |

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
