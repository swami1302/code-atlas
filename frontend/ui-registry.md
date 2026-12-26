# UI registry

Visual patterns every new component should match. Colors are always shadcn tokens
(`bg-muted`, `text-destructive`, …), never hex values. Light theme only for now.

**A redesign is coming.** Its rules are in `DESIGN.md`, its classes under "Target design" at the end
of this file. Until a component is rebuilt, its entry just below describes the code as it is.
After rebuilding one, update that entry and delete its target entry.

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
Last updated: 2026-12-26

| Property     | Class                                              |
| ------------ | -------------------------------------------------- |
| Border       | `border-b`                                         |
| Title        | `text-sm font-medium` (`font-mono` for paths)      |
| Spacing      | `h-12 px-4`                                        |
| Icons, links | `text-muted-foreground hover:text-foreground`      |
| Note below   | `border-b px-4 py-2 text-sm text-muted-foreground` |

**Pattern notes:** `h-12` on every bar (chat, code viewer, chat sidebar), so they line up
side by side. Icon-only buttons in a bar: `Button size="icon" variant="ghost"` with an
`aria-label`. A sentence about the whole page ("Indexing paused…") is a note below the bar
with `role="status"`, not text in the bar: there it would squeeze the title on a phone.

### Account (sign-in button, signed-in user)

File: components/account.tsx
Last updated: 2026-12-24

| Property       | Class                                                  |
| -------------- | ------------------------------------------------------ |
| Sign-in button | link with `cn(buttonVariants({ variant: "outline" }))` |
| Avatar         | `rounded-full`, 24px                                   |
| Username       | `text-sm`                                              |
| Sign out       | `Button variant="ghost"`                               |
| Spacing        | `gap-2`                                                |
| Error          | below the button, `text-sm text-destructive`           |

**Pattern notes:** a link that looks like a button always wraps `buttonVariants` in `cn()`.
Without it, the base `border-transparent` wins and the outline is invisible.

### List with links

File: components/home.tsx (RepoList)
Last updated: 2026-12-26

| Property    | Class                                                           |
| ----------- | --------------------------------------------------------------- |
| Border      | `divide-y border`                                               |
| Radius      | `rounded-lg`                                                    |
| Heading     | `text-sm font-medium`                                           |
| Row         | `px-4 py-3 text-sm`                                             |
| Hover       | `hover:bg-muted`                                                |
| State badge | `Badge` `secondary`, also for Paused; `destructive` when failed |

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

## Target design

From the design canvas in `assets/`, 2026-12-24. Not built yet.

### Target: shared

| Property    | Class                                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Focus       | `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background` |
| Radius      | `rounded-sm` marks, `rounded-lg` controls, `rounded-xl` containers                                                                         |
| Hover       | `hover:bg-muted`; primary button `hover:bg-primary/90`                                                                                     |
| Shadow      | none                                                                                                                                       |
| Text: error | `text-sm text-destructive`, `CircleAlert` `size-3.5`, `role="alert"`                                                                       |
| Text: note  | `text-sm text-muted-foreground`, `Info` `size-3.5`                                                                                         |

### Target: buttons

| Size    | Class                                                | For                        |
| ------- | ---------------------------------------------------- | -------------------------- |
| Default | `h-9 px-3.5 text-sm`                                 | Add                        |
| Small   | `h-8 px-3 text-sm`                                   | Ask, Stop, Retry, New chat |
| Large   | `h-11 px-5 text-[0.9375rem]`                         | Landing page               |
| Icon    | `size-8 text-muted-foreground hover:text-foreground` | Bars                       |

**Pattern notes:** our `ui/button.tsx` is one step smaller at each size (`h-8`, `h-7`, `h-9`), and its
outline uses `border-border`; the design uses `border-input`. Change them there, once.

### Target: top bar (landing, home) and app bars

| Property     | Class                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| Top bar      | `border-b bg-background`; inside `mx-auto h-14 max-w-6xl px-6`                                                |
| App bar      | `h-12 border-b px-4 gap-2`                                                                                    |
| Repo name    | `text-sm font-medium`, the owner in `font-normal text-muted-foreground`                                       |
| Theme switch | `rounded-lg border border-input p-0.5 gap-0.5`, a `role="radiogroup"`                                         |
| Theme option | `size-7 rounded-md text-muted-foreground aria-checked:bg-muted aria-checked:text-foreground`, icon `size-3.5` |

### Target: user menu

| Property | Class                                                                                |
| -------- | ------------------------------------------------------------------------------------ |
| Trigger  | `rounded-lg py-1 pr-1 pl-2 text-sm hover:bg-muted`                                   |
| Avatar   | `size-7 rounded-full border` (`size-8` in the open menu)                             |
| Menu     | `w-60 rounded-xl border bg-popover p-1 text-sm`                                      |
| Item     | `rounded-lg px-2.5 py-1.5 gap-2 hover:bg-muted`, icon `size-4 text-muted-foreground` |
| Divider  | `my-1 h-px bg-border`                                                                |

### Target: repository list and form

| Property     | Class                                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Input        | `h-9 rounded-lg border-input bg-card px-3 text-sm`; focus `border-ring ring-2 ring-ring/30`; error `border-destructive` |
| List         | `divide-y rounded-xl border bg-card`                                                                                    |
| Row          | `px-4 py-3 text-sm gap-3 hover:bg-muted`; owner muted, name `font-medium`                                               |
| Failed row   | not a link; reason in `text-destructive`, ghost Retry button                                                            |
| Badge        | `rounded-lg border-input px-2 py-0.5 text-xs font-medium`, icon `size-3` (`Clock`, `Loader2`, `Check`)                  |
| Failed badge | `bg-destructive text-primary-foreground`, `CircleAlert`                                                                 |
| Empty state  | `rounded-xl border border-dashed border-input px-6 py-10 text-center text-sm`                                           |

### Target: coordinate (citation)

| Property   | Class                                                                                                                               |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Tag        | `mx-0.5 inline-flex items-stretch rounded-sm border bg-card align-[-3px] font-mono text-xs leading-4 font-medium whitespace-nowrap` |
| Cells      | `px-1.5 py-px`; the lines cell adds `border-l text-muted-foreground`                                                                |
| Hover      | `hover:border-input hover:bg-muted`                                                                                                 |
| Open       | `aria-pressed:border-route aria-pressed:bg-route aria-pressed:text-primary-foreground`                                              |
| Made up    | a `span`: `border-dashed border-destructive text-destructive`, cells `line-through`, with an `sr-only` explanation                  |
| In a step  | the same tag, not clickable                                                                                                         |
| As a title | `font-mono text-[13px] leading-5 font-medium`, folder muted, lines `ml-2 border-l pl-2`                                             |

### Target: route steps

| Property      | Class                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| Row           | `relative flex gap-3 pb-3 text-sm text-muted-foreground`                                             |
| Line          | `absolute top-[17px] -bottom-[3px] left-[4.5px] w-px bg-route`                                       |
| Broken line   | `border-l border-dashed border-muted-foreground`, before a stop, limit or error                      |
| Marker        | `mt-[5px] size-2.5 shrink-0`                                                                         |
| Done          | `rounded-full bg-route`                                                                              |
| Working       | `rounded-full border-2 border-route bg-background motion-safe:animate-pulse`, text `text-foreground` |
| Answer        | `rotate-45 rounded-[1px] bg-route`                                                                   |
| Stopped       | `rounded-full border-[1.5px] border-muted-foreground bg-background`                                  |
| Limit reached | `rounded-[1px] border-[1.5px] border-muted-foreground`                                               |
| Error         | `rounded-full border-2 border-destructive bg-background`, text `text-destructive`                    |
| Folded        | a `details` with small dots (`size-1.5`, joined by `h-px w-2.5 bg-route`) and "4 steps"              |

**Pattern notes:** open while the agent works, folded once the answer is there.

### Target: message and message box

| Property    | Class                                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------ |
| Question    | `ml-auto max-w-[85%] rounded-xl bg-muted px-4 py-2 leading-relaxed whitespace-pre-wrap`                                  |
| Answer      | `leading-relaxed`                                                                                                        |
| Inline code | `rounded-sm bg-muted px-1 font-mono text-[0.85em]`                                                                       |
| Code block  | `rounded-xl bg-muted p-3 font-mono text-[13px] leading-[22px]`                                                           |
| Message box | `rounded-xl border border-input bg-card`; focus `focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30` |
| Text area   | `border-0 bg-transparent px-3.5 pt-3 text-sm shadow-none focus-visible:ring-0`                                           |
| Hint        | `text-xs text-muted-foreground`, left of the button                                                                      |

**Pattern notes:** one box with the button inside. Ask turns into Stop (outline, square icon) in the
same place.

### Target: code viewer

| Property    | Class                                                                                  |
| ----------- | -------------------------------------------------------------------------------------- |
| Panel       | `bg-card xl:border-l`                                                                  |
| Lines       | `min-w-max font-mono text-[13px] leading-[22px]`, so the tint covers long lines too    |
| Line number | `w-12 border-l-2 border-transparent pr-4 text-right text-muted-foreground select-none` |
| Cited line  | `bg-route/8`, its number `border-route text-foreground`                                |

### Target: landing page

| Property     | Class                                                                           |
| ------------ | ------------------------------------------------------------------------------- |
| Demo boxes   | `rounded-xl border bg-card`                                                     |
| Contour map  | lines `var(--border)` 0.8px, every fourth `var(--contour)` 1.1px, `aria-hidden` |
| Route        | `var(--route)` 1.75px, round caps, `size-3` dots                                |
| How it works | `bg-foreground` line and `size-3` dots, the last a diamond; not magenta         |
| Legend       | `divide-y rounded-xl border bg-card`, rows `px-5 py-4`                          |
