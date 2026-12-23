-- Phase 2 slice C: documents and the topology tables.
--
-- Derived from 04-DATA_MODEL.md (attachments, drawings, drawing_pages,
-- diagram_elements, diagram_edges) and 02-PRD.md section E (PRD-DWG-001 to 006).
--
-- Storage is never client-writable: a document row is the only way to a stored
-- object, the object path is `tenant_id/document_id` and nothing else, and the
-- bucket stays private. The API validates type and size before it uploads and
-- serves downloads as a short-lived signed URL after a permission check.
--
-- Topology is documented-only in this slice. That is a check constraint, not a
-- habit: the provenance column admits exactly 'documented' until an observed or
-- simulated overlay is designed (ADR-0006, PRD-DWG-005).
--
-- No DELETE grant on any table (D-15a). Transaction control belongs to the caller.

create table documents (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  title text not null check (length(btrim(title)) > 0),
  kind text not null default 'other'
    check (kind in ('drawing', 'photo', 'manual', 'certificate', 'report', 'other')),
  storage_bucket text not null default 'asset-documents' check (storage_bucket = 'asset-documents'),
  -- `tenant_id/document_id`: no caller-supplied path, so no traversal and no
  -- cross-tenant object can be named.
  storage_path text not null check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'),
  original_filename text not null check (length(btrim(original_filename)) > 0),
  mime_type text not null,
  byte_size bigint not null check (byte_size > 0 and byte_size <= 26214400),
  checksum_sha256 text check (checksum_sha256 is null or checksum_sha256 ~ '^[0-9a-f]{64}$'),
  provenance text not null default 'documented'
    check (provenance in ('documented', 'observed', 'simulated')),
  uploaded_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_id_tenant_key unique (id, tenant_id),
  constraint documents_tenant_path_key unique (tenant_id, storage_path)
);
create index documents_tenant_created_idx on documents (tenant_id, created_at desc);

-- PRD-DWG-002: a document is attached to an asset or to a site, and to exactly
-- one of them per row. Two rows may attach the same document to two things.
create table document_links (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  document_id uuid not null,
  asset_id uuid,
  site_id uuid,
  linked_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint document_links_document_fkey
    foreign key (document_id, tenant_id) references documents (id, tenant_id) on delete restrict,
  constraint document_links_asset_fkey
    foreign key (asset_id, tenant_id) references assets (id, tenant_id) on delete restrict,
  constraint document_links_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint document_links_one_target check (num_nonnulls(asset_id, site_id) = 1)
);
create unique index document_links_document_asset_key on document_links (document_id, asset_id)
  where asset_id is not null;
create unique index document_links_document_site_key on document_links (document_id, site_id)
  where site_id is not null;
create index document_links_tenant_asset_idx on document_links (tenant_id, asset_id);
create index document_links_tenant_site_idx on document_links (tenant_id, site_id);

create table diagrams (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  site_id uuid not null,
  name text not null check (length(btrim(name)) > 0),
  description text,
  provenance text not null default 'documented' check (provenance = 'documented'),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint diagrams_site_fkey
    foreign key (site_id, tenant_id) references sites (id, tenant_id) on delete restrict,
  constraint diagrams_id_tenant_key unique (id, tenant_id),
  constraint diagrams_id_site_tenant_key unique (id, site_id, tenant_id)
);
create index diagrams_tenant_site_idx on diagrams (tenant_id, site_id, created_at desc);

-- PRD-DWG-004 / ADR-0005: a node may reference a canonical asset, and an
-- annotation node may not. The reference is the link; the label is decoration.
create table diagram_nodes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  diagram_id uuid not null,
  asset_id uuid,
  label text not null check (length(btrim(label)) > 0),
  shape text not null default 'device' check (shape in ('device', 'area', 'text', 'note')),
  page_number integer not null default 1 check (page_number between 1 and 200),
  x numeric(9, 2) not null default 0,
  y numeric(9, 2) not null default 0,
  provenance text not null default 'documented' check (provenance = 'documented'),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint diagram_nodes_diagram_fkey
    foreign key (diagram_id, tenant_id) references diagrams (id, tenant_id) on delete restrict,
  constraint diagram_nodes_asset_fkey
    foreign key (asset_id, tenant_id) references assets (id, tenant_id) on delete restrict,
  constraint diagram_nodes_id_diagram_tenant_key unique (id, diagram_id, tenant_id)
);
create index diagram_nodes_tenant_diagram_idx on diagram_nodes (tenant_id, diagram_id);

-- Both ends must be nodes of the same diagram and the same tenant, which the
-- composite keys enforce; a self-loop is refused because it says nothing.
create table diagram_edges (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id) on delete restrict,
  diagram_id uuid not null,
  from_node_id uuid not null,
  to_node_id uuid not null,
  label text,
  kind text not null default 'physical' check (kind in ('physical', 'logical', 'annotation')),
  page_number integer not null default 1 check (page_number between 1 and 200),
  provenance text not null default 'documented' check (provenance = 'documented'),
  created_by uuid references users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint diagram_edges_diagram_fkey
    foreign key (diagram_id, tenant_id) references diagrams (id, tenant_id) on delete restrict,
  constraint diagram_edges_from_fkey
    foreign key (from_node_id, diagram_id, tenant_id)
    references diagram_nodes (id, diagram_id, tenant_id) on delete restrict,
  constraint diagram_edges_to_fkey
    foreign key (to_node_id, diagram_id, tenant_id)
    references diagram_nodes (id, diagram_id, tenant_id) on delete restrict,
  constraint diagram_edges_not_self check (from_node_id <> to_node_id),
  constraint diagram_edges_pair_key unique (diagram_id, from_node_id, to_node_id, kind)
);
create index diagram_edges_tenant_diagram_idx on diagram_edges (tenant_id, diagram_id);

create trigger documents_set_updated_at before update on documents
  for each row execute function set_updated_at();
create trigger diagrams_set_updated_at before update on diagrams
  for each row execute function set_updated_at();
create trigger diagram_nodes_set_updated_at before update on diagram_nodes
  for each row execute function set_updated_at();
create trigger diagram_edges_set_updated_at before update on diagram_edges
  for each row execute function set_updated_at();

-- Documents keep the slice B provenance guard: a tenant request records
-- documentation, never an observation.
create trigger documents_provenance_guard before insert or update on documents
  for each row execute function provenance_guard();

alter table documents enable row level security;
alter table document_links enable row level security;
alter table diagrams enable row level security;
alter table diagram_nodes enable row level security;
alter table diagram_edges enable row level security;

revoke all on documents, document_links, diagrams, diagram_nodes, diagram_edges from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on documents, document_links, diagrams, diagram_nodes, diagram_edges from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on documents, document_links, diagrams, diagram_nodes, diagram_edges from authenticated';
  end if;
end;
$$;

create policy documents_select_tenant on documents
  for select to authenticated using (tenant_id = current_tenant_id());
create policy documents_insert_tenant on documents
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy documents_update_tenant on documents
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy document_links_select_tenant on document_links
  for select to authenticated using (tenant_id = current_tenant_id());
create policy document_links_insert_tenant on document_links
  for insert to authenticated with check (tenant_id = current_tenant_id());

create policy diagrams_select_tenant on diagrams
  for select to authenticated using (tenant_id = current_tenant_id());
create policy diagrams_insert_tenant on diagrams
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy diagrams_update_tenant on diagrams
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy diagram_nodes_select_tenant on diagram_nodes
  for select to authenticated using (tenant_id = current_tenant_id());
create policy diagram_nodes_insert_tenant on diagram_nodes
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy diagram_nodes_update_tenant on diagram_nodes
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

create policy diagram_edges_select_tenant on diagram_edges
  for select to authenticated using (tenant_id = current_tenant_id());
create policy diagram_edges_insert_tenant on diagram_edges
  for insert to authenticated with check (tenant_id = current_tenant_id());
create policy diagram_edges_update_tenant on diagram_edges
  for update to authenticated using (tenant_id = current_tenant_id()) with check (tenant_id = current_tenant_id());

grant select, insert, update on documents to authenticated;
grant select, insert on document_links to authenticated;
grant select, insert, update on diagrams to authenticated;
grant select, insert, update on diagram_nodes to authenticated;
grant select, insert, update on diagram_edges to authenticated;
