# Panels that open from a control

Taken 2026-12-30 against the running web app with the demo account, at 1440x900 (desktop) and
390x844 (phone). Each shot has its picker or row menu open, because that is the state the
defect appeared in: at rest every one of these screens looked fine.

The rule these prove is in `docs/UI-RULES.md` section 6. A panel opens from a control but is not
part of the box around it: it renders at the end of `<body>`, is positioned against the control,
flips above it when there is no room below, and is never clipped by a card or a table.

- `diagrams-add-node-asset-{desktop,phone}` - the screen Mo photographed. Add a node > Asset:
  the list now runs over the "Connect two nodes" card instead of being cut off at the edge of
  the "Add a node" card.
- `diagrams-filters-{desktop,phone}` - the Customer picker in the filter bar.
- `assets-row-menu-{desktop,phone}` - a row's "..." menu inside the table, opening past the
  table's own scroll box and over the card footer.
- `networks-row-menu-{desktop,phone}` - the same menu on Networks.
- `connections-asset-picker-{desktop,phone}`, `documents-picker-{desktop,phone}`,
  `locations-picker-{desktop,phone}`, `sites-picker-{desktop,phone}` - the filter pickers on the
  other list screens.

Measured, not eyeballed: every open panel on these screens was checked for a clipping ancestor,
for the element actually on top at its own coordinates, and for running off the viewport. Before
the fix five panels failed (Assets x3, Networks, Connections) and the Diagrams picker opened
310px tall under a card that ended 184px above the bottom of its own list. After it, none do.
