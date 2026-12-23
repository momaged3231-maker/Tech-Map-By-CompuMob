# ADR: the site documentation report

**Status:** accepted, revisitable.
**Context:** Mo's requirement is that a report is something he can put in front of a
client without editing it first, and that its gaps are visible rather than hidden. A
report that reads as complete when the record is thin is worse than no report, because
he will present it.

## Decision

One document, built from the site record, with two outputs from the same builder:

- `GET /api/v1/sites/:siteId/report` — the document as JSON, for a screen.
- `GET /api/v1/sites/:siteId/report.html` — the same document as one self-contained
  HTML page with print styles, which prints or saves as PDF from the browser.

The builder (`apps/api/src/modules/reports/report.builder.ts`) is pure: rows in, document
out. The renderer (`report.html.ts`) is the only thing that produces markup. Because both
outputs come from one builder, the JSON and the printed page cannot disagree about what
the site contains, and every rule below is testable without a database.

Reading a report is a read of the site, so it uses the existing `site:read` permission.
There is no separate report permission to grant, forget or drift.

## What belongs in a client-facing document

- The site name and the customer name. Nothing else identifies the tenant.
- Assets by the client's own tag, with name, status, manufacturer and model.
- Interfaces by name, with kind, MAC and their addresses, primary first.
- Segments with their network, CIDR, gateway, VLAN and member count.
- Documented connections, with each end described as the client reads it: `SW-01 Gi0/1`.
- A generated-at timestamp.
- The gap lists, in the document itself, above the detail.

## What must never appear

- Any internal identifier: no UUIDs, no tenant id, no user id, no storage bucket or
  object path, no document id. The report has no field for them and the builder maps
  rows field by field, so a new column cannot leak in by accident.
- Any audit field: no created-by, updated-by, audit events, or request ids.
- Any membership or identity data: no user emails, no roles, no invitation state. A
  client document is not a place to disclose who at the provider has access.
- Any other tenant's data, and any document content or download link. The report names
  that documents exist only if a later slice adds a document index; today it does not
  reference them at all.
- Any address outside the site being reported.

A test asserts the built document contains no UUID-shaped string, no `storage` reference
and no `@` at all, so the rule fails loudly if a field is added carelessly.

## Gaps, defined exactly

The report lists four gap lists and counts them in the summary:

1. **Assets with no interface recorded** — the device is in the record, but nothing
   about how it connects is.
2. **Interfaces with no address recorded** — a port is documented, its addressing is not.
3. **Segments with no members** — a segment nobody is attached to.
4. **Connections with fewer than two ends** — a link recorded with one end, so nothing
   is actually joined.

"Addresses with no device" was in the original brief and is deliberately not a list
here: the schema makes it impossible. An address belongs to an interface, and an
interface belongs to an asset, both `not null`, so an address cannot exist without a
device. The nearest real gap is list 2, an interface with no address. Recording that
instead keeps the report honest rather than printing an always-empty section.

## Rejected alternatives

- **A PDF library server-side (pdfkit or similar).** Free, but a new dependency and a
  font pipeline to keep working, for an output the browser already produces from the
  print stylesheet. Revisit if a client ever needs a PDF generated without a browser,
  for example as an email attachment.
- **Rendering the report in the web app from JSON.** Cheaper, but then the document
  depends on a JavaScript bundle and on the caller remembering to include the gaps. The
  server-rendered page prints identically everywhere and carries the gaps by construction.
- **A Word or Excel export.** A different deliverable, not this one. If a client asks for
  an editable format, it is a separate ADR.

## Consequences

- The report is read-only and generates no audit event. If a client-facing export later
  needs a record of who produced it, that is a deliberate addition, not an oversight.
- Every new column on assets, interfaces, addresses or segments is invisible to the
  report until the builder maps it. That is the point: visibility is a decision.
- Large sites produce a long page. Pagination is not applied inside a document; the
  page is one document by design, and a site with thousands of assets is a case for a
  future summary-then-detail split.
