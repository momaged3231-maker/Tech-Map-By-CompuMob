# Interface rules: how a TechMap screen is put together

Written 2026-12-30 for whoever touches the web app next. Five minutes to read. It is the rule
set the screens were tidied onto, so the next screen arrives consistent instead of needing the
same corrections again.

The short version: the design system was never the problem. `apps/web/app/globals.css` holds real
tokens, one card, one table, one toolbar, one empty state and one set of controls, and the shared
components in `apps/web/components/ui` sit on top of it. The defects came from screens that
bypassed it: a control with no class, an inline `style` that undid a rule, an identifier with no
`nowrap`, a value printed without the formatter its neighbour used. When you add a screen, build
it from the primitives; when you find one that is not, move it back rather than inventing a
local fix.

## 1. Layout primitives

Use these and do not re-implement them:

| Need | Use |
| --- | --- |
| Page title, subtitle, actions | `PageHeader` |
| A boxed section | `Card`, `CardHead`, `CardBody`, `CardFoot` |
| A row of filters or actions | `Toolbar`, `.filter-panel` |
| A form field | `Field` (label above, hint below, error replaces hint) |
| A status | `Badge` / `StatusPill` (one mapping from API enum to tone) |
| A table | `.table-wrap > table.table`, with `data-label` on every cell |
| Nothing yet / loading / refused | `EmptyState`, `LoadingState`, `ResourceAlerts` |

Anything a screen needs that is not here goes into `globals.css` as a named class, never into an
inline `style`. Inline styles are how two screens drifted apart in the first place: the one
remaining example is the connection "Ends" cell, which sets `white-space: normal` to allow a
wrapped list of two asset names, and it is commented where it sits.

## 2. Spacing and cards

- One 4px grid: `--space-1` 4px, `--space-2` 8px, `--space-3` 12px, `--space-4` 16px,
  `--space-5` 24px, `--space-6` 32px. No arbitrary gaps.
- A card is `1px solid var(--line)`, `--radius-lg` (12px), `--shadow-1`. Header 14/16px padding,
  body 16px, tight body 10/12px, footer 10/16px with the surface-2 background. Do not invent a
  card with a different radius or padding: that is what makes two boxes on one screen look like
  two products.
- Content column: `.content` is `max-width: 1560px` with 24/28px padding, 16px on a phone. A
  screen never sets its own page width.
- Sidebar is fixed at 244px and becomes an off-canvas drawer under 1080px. Do not add a second
  navigation.

## 3. Tables

- Every table is `.table-wrap > table.table`. `.table-wrap` scrolls horizontally; the page never
  does.
- Every `td` and row-header `th` carries `data-label`. Under 760px the table becomes a stack of
  labelled rows, and a cell without a label loses its column name.
- Column classes carry meaning: `.table__num` right-aligns and uses tabular numerals,
  `.table__actions` is `width: 1%` and `nowrap` so the action column never wraps a button.
- Identifiers (asset tag, IP, MAC, serial, CIDR) are `.mono` and never wrap. A browser breaks at
  a hyphen and after a dot, so `TM-000101` used to stack into three lines. The rule lives in
  `globals.css`; keep new identifier cells monospace so they inherit it.
- A long value in a phone cell is a flex child. It needs `min-width: 0` or it refuses to shrink
  and pushes the card past the screen edge; the phone block in `globals.css` does this for every
  cell.

## 4. Forms

- Label above the control, hint under it, error in place of the hint. `Field` does all three.
- Controls are 34px tall, 44px on a coarse pointer. One primary button per screen area; a
  repeated row action is `btn--sm`, never `btn--primary`.
- A form row that mixes a checkbox, a textarea and a button aligns on the control's baseline,
  not on the tallest item. If it looks ragged, the container is a grid with `align-items: end`.
- A form that writes shows its failure inline (`ResourceAlerts`), never as a toast that
  disappears.

## 5. Overflow, and long strings

The three cases that actually broke, and the rule for each:

1. **An identifier with punctuation in it** (tag, IP, serial, MAC): `white-space: nowrap`. If the
   row does not fit, the table scrolls inside its own box. Never let an identifier break.
2. **A string with no spaces in it** (URL, filename, email): `overflow-wrap: break-word` on the
   containing block, so it breaks only when it would otherwise overflow. Card bodies, alert
   bodies, page subtitles and table cells already have this.
3. **Prose in a narrow column**: allow it to wrap, and give the column a sensible minimum
   (`.kv` uses 200px, which holds a 26-character serial on one line). A column that forces a
   word onto four lines is a column-width bug, not a typography choice.

Text is never clipped to hide a problem. If something is too long for where it sits, the layout
changes, not the string.

## 6. Panels that open from a control

A picker, a dropdown or a row menu is not part of the box it sits in, and must never be
clipped or covered by it. Build them on `AnchoredPopover` (`apps/web/components/ui/popover.tsx`):
it renders the panel at the end of `<body>`, positions it against the control in viewport
coordinates, flips it above the control when there is no room below, keeps it inside the
window, and follows the page or the table while it scrolls.

Why it is a rule and not a preference: a card is `overflow: hidden` (that is what keeps its
rounded corners) and a table scrolls its rows inside `.table-wrap`. A panel positioned inside
either one is cut off at the box's edge and painted under the next card, and no `z-index`
can undo clipping - the browser cuts the pixels before stacking matters. This is what Mo
photographed on 2026-12-30 on Diagrams: the Add-a-node asset picker opened 310px tall under a
card that ended 184px above the bottom of its own list.

- Never give a panel `position: absolute` inside a card, a table or a scroll box.
- The panel's look stays in `globals.css` (`.combo__popover`, `.menu__popover`); only its
  coordinates are set from JavaScript, and that is the one sanctioned inline style in the app
  besides the connection "Ends" cell.
- An owner that closes on an outside click must also check the panel element, because the
  panel is no longer a descendant of the control. `AnchoredPopover` takes `panelRef` for this.
- If a new overlay cannot use `AnchoredPopover`, it needs a reason in the review: the failure
  it reintroduces is invisible in a screenshot of the page at rest and only shows up with the
  panel open near the bottom of a card.

## 7. Dates, numbers, and empty values

- A date is rendered by one helper per screen (`day()` for a day, `when()` for a timestamp).
  Two formats on one screen is a bug: the Work screen printed a fault's day as `2026-12-22` and
  the visit below it as `2026-12-22T12:48:46.719Z`.
- An absent value is an em dash, not an empty cell and not the word "undefined".
- Numbers in tables use `font-variant-numeric: tabular-nums`.

## 8. Failure screens are part of the product

`app/error.tsx` and `app/not-found.tsx` render inside the product's own frame (the sign-in card
and the shared buttons). A failure that arrives as unstyled browser text with a native button
reads as a broken product rather than a broken screen, and these pages appear in front of clients.

## 9. What we took from the design-skill repositories, and what we rejected

Checked 2026-12-30: `LeoStehlik/no-slop-ui`, `pbakaus/impeccable`, `anthropics/skills`,
`flohoeller/affectui`, `Leonxlnx/taste-skill`, `Nutlope/hallmark`, `agshinrajabov/no-slop-design`,
`prathameshagrawal/design-anti-slop`, `nextlevelbuilder/ui-ux-pro-max-skill`, `emilkowalski/skills`.

Taken, because it matches a dense admin product: `no-slop-ui`'s review checklist (clipping, missing
states, buried actions, hard-to-scan tables) and its numeric fallbacks (sidebar 240-260px, card
radius 8-12px with a 1px border and a shadow under 8px blur, a 4/8/12/16/24/32 spacing scale,
14-16px body text). `impeccable`'s audit-then-critique order, which is how this pass was run.

Rejected, with the reason:

- **Art-direction skills** (`taste-skill`, `hallmark`, `no-slop-design`): written for landing pages
  and marketing sites, where air and drama are the point. A table that shows forty assets wants
  density instead.
- **`affectui`**: a React component library for agent interfaces, not a rule set for an admin
  product.
- **`emilkowalski/skills`**: motion and interaction craft; nothing here needed motion, and the
  product's rule is that motion stays under 200ms and never bounces.
- **Rules that fight the existing system**: "no status dots", "no pill buttons everywhere" and
  "no metric-card grid". TechMap uses a dot inside a status pill and a row of three stat cards,
  both deliberately, and both read clearly at this density. Changing them would be a redesign,
  which this pass was not.

## 10. Arabic and right-to-left (for waselerp, not for TechMap)

TechMap is English and left-to-right (`app/layout.tsx`, `lang="en"`), so nothing above is RTL
specific. It is written with logical properties (`margin-inline-start`, `inset-inline-end`) and
those keep working in RTL. When the same rules are applied to waselerp, which is Arabic:

- Keep the logical properties and add `dir="rtl"`; do not fork the stylesheet.
- The identifier rule still applies, but Arabic-Indic digits and mixed Arabic/Latin values in one
  cell need `unicode-bidi: plaintext` on the value so each run keeps its own direction.
- Numbers, IPs and asset tags stay LTR inside an RTL page; wrap them in `dir="ltr"` where they sit
  next to Arabic text.
- Line height needs a little more room: Arabic glyphs and diacritics sit lower and higher than
  Latin. 1.5 becomes 1.6-1.7 for body copy.
- Do not apply Latin letter-spacing to Arabic text; it breaks the joins.
