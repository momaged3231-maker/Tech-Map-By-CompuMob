-- Documents get versions, and a delete that does not destroy anything.
--
-- Replacing a document used to mean uploading a second one and hoping everyone
-- picked the right row. A version is now a row that supersedes the row before it:
-- the history stays, the storage object stays, and "which one is current" has an
-- answer that is derived (no successor) rather than a flag that can drift.
--
-- Deleting is a soft delete. There is no DELETE grant on any table (D-15a) and this
-- migration does not add one: `deleted_at` hides a document from lists and refuses
-- downloads, while the row, its links, its stored object and its audit trail remain.

alter table documents add column version int not null default 1 check (version >= 1);
alter table documents add column supersedes_id uuid;
alter table documents add column deleted_at timestamptz;

alter table documents add constraint documents_supersedes_fkey
  foreign key (supersedes_id, tenant_id) references documents (id, tenant_id) on delete restrict;
alter table documents add constraint documents_supersedes_not_self
  check (supersedes_id is null or supersedes_id <> id);

-- A version is replaced at most once, so the chain is a line and not a tree.
create unique index documents_one_successor_key on documents (supersedes_id)
  where supersedes_id is not null;
create index documents_tenant_live_idx on documents (tenant_id, created_at desc)
  where deleted_at is null;
