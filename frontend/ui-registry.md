# UI registry

Visual patterns every new component should match. The rules behind them are in `DESIGN.md`.
Colours are always tokens (`bg-muted`, `text-destructive`, …): no hex values and no `dark:`
classes, so every component works in both themes.

## Shared

| Property              | Class                                                                          |
| --------------------- | ------------------------------------------------------------------------------ |
| Background            | `bg-background` for pages, `bg-card` for anything lying on them                |
| Text: primary         | `text-foreground` (inherited)                                                  |
| Text: secondary       | `text-muted-foreground`                                                        |
| Text: status, caption | `text-sm text-muted-foreground`                                                |
| Border                | `border`, `border-b`, … (default colour); `border-input` for controls          |
| Radius                | `rounded-sm` marks, `rounded-lg` controls, `rounded-xl` containers             |
| Hover                 | `hover:bg-muted`; an icon or quiet link `hover:text-foreground`                |
| Focus                 | nothing to add: `:focus-visible` in `globals.css` covers every link and button |
| Shadow                | none                                                                           |
| Loading               | `Loader2` with `animate-spin`                                                  |

**Pattern notes:** a field inside a box (input, textarea) turns the global focus outline off
with `outline-none` and shows focus on its border instead: `border-ring ring-2 ring-ring/30`.

### Error text

File: components/error-text.tsx
Last updated: 2026-12-27

| Property | Class                                         |
| -------- | --------------------------------------------- |
| Text     | `text-sm text-destructive`, `role="alert"`    |
| Icon     | `CircleAlert`, `mt-[3px] size-3.5`, `gap-1.5` |

**Pattern notes:** use `<ErrorText>` for every error in a page, so colour is never the only
sign. A neutral note about an answer looks the same with `Info` and `text-muted-foreground`.

### Button

File: components/ui/button.tsx
Last updated: 2026-12-27

| Property      | Class                                                            |
| ------------- | ---------------------------------------------------------------- |
| Base          | `rounded-lg text-sm font-medium gap-2`, icon `size-4`            |
| `default`     | `bg-primary text-primary-foreground hover:bg-primary/90`         |
| `outline`     | `border border-input hover:bg-muted`                             |
| `ghost`       | `hover:bg-muted`                                                 |
| `destructive` | `bg-destructive text-primary-foreground hover:bg-destructive/90` |
| Sizes         | default `h-9 px-3.5`, `sm` `h-8 px-3`, `lg` `h-11 px-5`          |
| `icon`        | `size-8 text-muted-foreground hover:text-foreground`             |
| Disabled      | `opacity-40`                                                     |

**Pattern notes:** one `default` button per view. `destructive` only inside a confirm box; what
opens the box is a quiet `ghost` button. Icon-only buttons need an `aria-label`. A link
that looks like a button uses `cn(buttonVariants({ … }))`.

### Badge

File: components/ui/badge.tsx
Last updated: 2026-12-27

| Property      | Class                                                              |
| ------------- | ------------------------------------------------------------------ |
| Base          | `rounded-lg border px-2 py-0.5 text-xs font-medium`, icon `size-3` |
| `outline`     | `border-input text-foreground`                                     |
| `destructive` | `border-transparent bg-destructive text-primary-foreground`        |

**Pattern notes:** repository states only, always an icon and a word. All states are `outline`,
only Failed is `destructive`.

### Input

File: components/ui/input.tsx
Last updated: 2026-12-27

| Property | Class                                                                       |
| -------- | --------------------------------------------------------------------------- |
| Box      | `h-9 rounded-lg border border-input bg-card px-3`                           |
| Text     | `text-base md:text-sm`, `placeholder:text-muted-foreground`                 |
| Focus    | `focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30` |
| Error    | `aria-invalid:border-destructive`, with an `ErrorText` below it             |

**Pattern notes:** every text field is `text-base` on a phone, because Safari zooms into
smaller ones.

## Bars and menus

### Top bar (landing, repositories)

File: components/top-bar.tsx
Last updated: 2026-12-27

| Property | Class                                                          |
| -------- | -------------------------------------------------------------- |
| Bar      | `border-b bg-background`, inside `h-14 max-w-6xl px-4 sm:px-6` |
| Name     | `text-[17px] font-semibold tracking-tight font-stretch-[90%]`  |
| Spacing  | `gap-2`                                                        |

**Pattern notes:** the logo with the name is always `Brand`, here and in the chat list's bar. It
links to the landing page.

### App bar (chat, chat list, code viewer)

File: components/chat.tsx, components/chat-sidebar.tsx, components/code-viewer.tsx
Last updated: 2026-12-27

| Property   | Class                                                                |
| ---------- | -------------------------------------------------------------------- |
| Bar        | `h-12 border-b px-4 gap-2` (`px-2` in the chat list)                 |
| Title      | `text-sm font-medium`; the owner `font-normal text-muted-foreground` |
| Buttons    | `Button size="icon" variant="ghost"`                                 |
| Status     | `text-sm text-muted-foreground`, `role="status"`                     |
| Note below | `border-b px-4 py-2 text-sm text-muted-foreground`, `role="status"`  |

**Pattern notes:** `h-12` on all three, so their lines meet. A sentence about the whole page
("Indexing paused…") is a note below the bar: in the bar it would squeeze the title on a phone.

### Theme switch

File: components/theme-toggle.tsx
Last updated: 2026-12-27

| Property | Class                                                      |
| -------- | ---------------------------------------------------------- |
| Box      | `rounded-lg border border-input p-0.5 gap-0.5`             |
| Option   | `size-7 rounded-md text-muted-foreground`, icon `size-3.5` |
| Selected | `aria-checked:bg-muted aria-checked:text-foreground`       |

### User menu

File: components/account.tsx
Last updated: 2026-12-27

| Property | Class                                                                                    |
| -------- | ---------------------------------------------------------------------------------------- |
| Trigger  | `rounded-lg py-1 pr-1 pl-2 text-sm hover:bg-muted`                                       |
| Avatar   | `rounded-full border bg-muted`, `size-7` (`size-8` in the menu)                          |
| Menu     | `rounded-xl border bg-popover p-1 text-sm`                                               |
| Item     | `rounded-lg px-2.5 py-1.5 gap-2 data-highlighted:bg-muted`, icon `text-muted-foreground` |
| Divider  | `my-1 h-px bg-border`                                                                    |

**Pattern notes:** Base UI's Menu, which brings the arrow keys, Escape and focus. Items are
marked with `data-highlighted`, for the mouse and the keyboard alike, not with `hover:`.

## Lists

### Repository list

File: components/repo-row.tsx, components/home.tsx
Last updated: 2026-12-28

| Property    | Class                                                                              |
| ----------- | ---------------------------------------------------------------------------------- |
| List        | `divide-y rounded-xl border bg-card text-sm`                                       |
| Row         | `py-3 gap-x-3 has-[a:hover]:bg-muted`; the link `py-1 pl-5`, the rest `pr-2 gap-2` |
| Name        | `text-base font-medium`, the owner `text-muted-foreground`                         |
| Details     | `text-xs text-muted-foreground gap-x-4`; branch and commit in `font-mono`          |
| Status line | `text-muted-foreground`, or `text-destructive` for a failed one or an error        |
| Actions     | `Button size="sm" variant="ghost"`, then the state, then delete (`size="icon"`)    |
| State       | `Badge`; "Ready" is only `text-xs text-muted-foreground` with a check              |
| Empty state | `rounded-xl border border-dashed border-input bg-background px-6 py-10 text-sm`    |

**Pattern notes:** only the link highlights the row, so a hovered button still stands out. An
error shows in the row it belongs to. Without room beside the name, the actions wrap to the next
line, on the right. "Ready" is the normal state, so it has no box: the others stand out.

### Limits left (scale bar)

File: components/usage-left.tsx
Last updated: 2026-12-28

| Property    | Class                                                  |
| ----------- | ------------------------------------------------------ |
| Text        | `text-sm`, the numbers `font-medium`                   |
| Bar         | `flex h-2 gap-0.5`, one cell for each question or repo |
| Still left  | `border border-foreground bg-foreground`               |
| Used        | `border border-input bg-background`                    |
| Explanation | `text-muted-foreground`                                |

**Pattern notes:** like the scale on a map. Filled means left, not used, the same as the text. Never
magenta. The bar is hidden from screen readers, because the text says the same.

### Confirm box (delete a repository or a chat)

File: components/confirm-delete.tsx
Last updated: 2026-12-28

| Property | Class                                                                         |
| -------- | ----------------------------------------------------------------------------- |
| Backdrop | `bg-background/80`                                                            |
| Box      | `rounded-xl border bg-popover p-4 text-sm text-popover-foreground`, no shadow |
| Title    | `text-lg font-semibold`, a question that names the thing                      |
| Text     | `mt-1 text-muted-foreground`                                                  |
| Error    | `ErrorText`, `mt-3`                                                           |
| Buttons  | `mt-4 gap-2`, right-aligned: `outline` to keep it, then `destructive`         |

**Pattern notes:** use `ConfirmDelete` for every delete: it brings the trash button too. It is Base
UI's `AlertDialog`, the right one for anything that can't be undone: a click outside
doesn't close it, and focus starts on the safe button. The buttons say what happens ("Keep it",
"Delete"), never "OK" or "Yes". An error stays in the box.

### Dialog (choose from GitHub)

File: components/repo-picker.tsx
Last updated: 2026-12-28

| Property    | Class                                                                           |
| ----------- | ------------------------------------------------------------------------------- |
| Backdrop    | `bg-background/80`                                                              |
| Box         | `rounded-xl border bg-popover text-sm text-popover-foreground`, no shadow       |
| Header      | `border-b p-4`; title `text-lg font-semibold`, line below it muted, `mt-1`      |
| Close       | `Button size="icon" variant="ghost"` with `X`, top right                        |
| Row         | `px-4 py-3 gap-3`, `divide-y`; no hover, because only its button does something |
| Row details | `text-xs text-muted-foreground`, right-aligned, hidden on a phone               |
| Row button  | `Button size="sm" variant="outline"`; done: `Check` and "Added", muted          |
| Status      | `p-4 text-muted-foreground`, or an `ErrorText` with a Retry button              |

**Pattern notes:** use Base UI's `Dialog`: it keeps the focus inside, closes on Escape and gives
the focus back. The header stays, only the list scrolls. An error of an action shows in the
header, so it is visible however far the list is scrolled.

### Chat list

File: components/chat-sidebar.tsx
Last updated: 2026-12-28

| Property     | Class                                                                          |
| ------------ | ------------------------------------------------------------------------------ |
| Bar          | `h-12 border-b px-2`, with `Brand`                                             |
| Way back     | `px-3 py-2 text-muted-foreground hover:bg-muted`, `ArrowLeft`                  |
| New chat     | `outline`, `sm`, the full width; `gap-2` to the way back                       |
| Container    | `px-2 pb-2 text-sm`, items `gap-1`                                             |
| Item         | `truncate rounded-lg px-3 py-2 hover:bg-muted`                                 |
| Current item | `aria-[current=page]:bg-muted aria-[current=page]:font-medium`                 |
| Status       | `px-3 py-2 text-muted-foreground`                                              |
| Delete       | `opacity-0`, shown by `group-hover`, `group-focus-within` and `pointer-coarse` |

**Pattern notes:** a button that only shows on hover must also show for the keyboard and on a touch
screen. The current item is marked with `aria-current`, so a screen reader knows it
too. Navigation has no lines between its items, unlike a list of things (`divide-y`).

### Edge to drag (width of the chat list and the code)

File: components/resizable-panel.tsx
Last updated: 2026-12-28

| Property      | Class                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------- |
| Area          | `-mx-1 w-2 cursor-col-resize touch-none select-none`, hidden when the panel covers the page |
| Hover, active | a 2px line over the border: `after:w-0.5`, `after:bg-input`; never magenta                  |
| Focus         | the global focus ring                                                                       |

**Pattern notes:** `role="separator"` with `tabIndex={0}` and the `aria-value…` attributes, so the
arrow keys work too. A double-click resets it. Use `ResizablePanel` for any panel beside the chat:
at least 352px (22rem) always stay for the chat.

### Panel that covers the page

File: components/chat-sidebar.tsx, components/code-viewer.tsx, lib/use-overlay.ts
Last updated: 2026-12-27

| Property  | Class                                                                |
| --------- | -------------------------------------------------------------------- |
| Chat list | `bg-background`, `fixed inset-0` on a phone, `md:static md:border-r` |
| Code      | `bg-card`, `absolute inset-0`, `xl:static xl:border-l`               |
| Covered   | `invisible` below the same width, so the Tab key can't reach it      |

**Pattern notes:** give such a panel the ref from `useOverlay`: focus goes in, Escape closes it,
focus comes back. Its first `<button>` must be Close.

## Chat

### New chat

File: components/chat.tsx, components/contour-map.tsx
Last updated: 2026-12-28

| Property   | Class                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------- |
| Background | `ContourMap` without `names`, in a `relative isolate` box                                 |
| Heading    | `text-[1.75rem] leading-8 font-semibold tracking-tight font-stretch-[90%]`                |
| Line below | `mt-2 text-muted-foreground`                                                              |
| Examples   | `Button size="sm" variant="outline"` with `bg-background`, `gap-2`, below the message box |

**Pattern notes:** anything with a border that lies on the map gets its own background, or the
lines run through its text. The message box is the same element before and after the first
question, so it keeps the cursor when it moves to the bottom.

### Coordinate (a citation)

File: components/coordinate.tsx
Last updated: 2026-12-27

| Property   | Class                                                                                   |
| ---------- | --------------------------------------------------------------------------------------- |
| Tag        | `mx-0.5 rounded-sm border bg-card align-[-3px] font-mono text-xs leading-4 font-medium` |
| Cells      | `px-1.5 py-px`; the lines cell adds `border-l text-muted-foreground`                    |
| Hover      | `hover:border-input hover:bg-muted`                                                     |
| Open       | `data-[open=true]:border-route …:bg-route …:text-primary-foreground`                    |
| Made up    | `border-dashed border-destructive text-destructive`, cells `line-through`               |
| As a title | `font-mono text-[13px] leading-5 font-medium`, folder muted, lines `ml-2 border-l pl-2` |

**Pattern notes:** every place in the code is drawn with this file, never by hand.
`CoordinateButton` in answers, `Coordinate` where it can't be clicked.

### Route steps

File: components/route-steps.tsx
Last updated: 2026-12-27

| Property      | Class                                                                                  |
| ------------- | -------------------------------------------------------------------------------------- |
| Row           | `gap-3 pb-3 text-sm text-muted-foreground`                                             |
| Line          | `w-px bg-route`; before a stop, limit or error `border-dashed border-muted-foreground` |
| Done          | `size-2.5 rounded-full bg-route`                                                       |
| Working       | `rounded-full border-2 border-route`, pulsing, text `text-foreground`                  |
| Answer        | `rotate-45 rounded-[1px] bg-route`                                                     |
| Stopped       | `rounded-full border-[1.5px] border-muted-foreground`                                  |
| Limit reached | `rounded-[1px] border-[1.5px] border-muted-foreground`                                 |
| Error         | `rounded-full border-2 border-destructive`, text `text-destructive`                    |

**Pattern notes:** open while the agent works, folded into `SmallRoute` and "4 steps" once the
answer is there. Each state has its own shape, not only its own colour.

### Message

File: components/chat-message.tsx, components/answer-text.tsx
Last updated: 2026-12-27

| Property    | Class                                                          |
| ----------- | -------------------------------------------------------------- |
| Question    | `ml-auto rounded-xl bg-muted px-4 py-2 leading-relaxed`        |
| Answer      | no box, `leading-relaxed`, `gap-3`                             |
| Inline code | `rounded-sm bg-muted px-1 font-mono text-[0.85em]`             |
| Code block  | `rounded-xl bg-muted p-3 font-mono text-[13px] leading-[22px]` |
| Note        | `text-sm text-muted-foreground` with `Info`                    |
| Token count | `text-xs text-muted-foreground`                                |
| Spacing     | `gap-3` in a message, `gap-8` between messages                 |

**Pattern notes:** everything said about an answer is a line below it, never a badge. Token
counts use `formatTokens` (lib/utils.ts), with the exact numbers in a `title`.

### Message box

File: components/composer.tsx
Last updated: 2026-12-27

| Property | Class                                                                    |
| -------- | ------------------------------------------------------------------------ |
| Box      | `rounded-xl border border-input bg-card`                                 |
| Focus    | `focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30` |
| Text     | `bg-transparent px-3.5 pt-3 text-base md:text-sm`                        |
| Hint     | `text-xs text-muted-foreground`                                          |

**Pattern notes:** one box with the button inside. Ask (`default`) turns into Stop (`outline`) in
the same place.

### Code

File: components/code-lines.tsx, lib/highlight.ts
Last updated: 2026-12-27

| Property    | Class                                                                             |
| ----------- | --------------------------------------------------------------------------------- |
| Lines       | `min-w-max font-mono text-[13px] leading-[22px]`, so the tint covers long lines   |
| Line number | `border-l-2 border-transparent pr-4 text-right text-muted-foreground select-none` |
| Cited line  | `bg-route/8`, its number `border-route text-foreground`                           |
| Keyword     | `font-weight: 600`                                                                |
| String      | `var(--literal)`, numbers too                                                     |
| Comment     | `var(--muted-foreground)` italic; punctuation the same, upright                   |

## Landing page

File: app/page.tsx, components/hero-demo.tsx, components/contour-map.tsx
Last updated: 2026-12-27

| Property     | Class                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------- |
| Section      | `max-w-6xl px-6 py-16 lg:py-24`, `border-t` between them                                  |
| Headline     | `text-[2.5rem] sm:text-[3.5rem] font-semibold tracking-tight font-stretch-[85%]`          |
| Heading      | `text-[1.75rem] leading-8 font-semibold tracking-tight font-stretch-[90%]`                |
| Lead         | `text-lg text-muted-foreground`                                                           |
| Demo boxes   | `rounded-xl border bg-card`                                                               |
| Contour map  | `var(--border)`, every fourth line `var(--contour)`                                       |
| Route        | `var(--route)`, 1.75px, `size-3` dots                                                     |
| How it works | `bg-foreground` line and dots, the last a diamond; not magenta                            |
| Search       | boxes `rounded-xl border bg-card px-5 py-4`, joined by `bg-foreground` lines; not magenta |
| Legend       | `divide-y rounded-xl border bg-card`, rows `px-5 py-4`                                    |
| Limits       | `border-t border-foreground pt-4`, title `text-lg font-semibold`, no box                  |

**Pattern notes:** the numbers in "How it finds the right lines" and "Limits" are written by hand,
the backend's values. Change both together.
