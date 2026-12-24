drop index if exists documents_tenant_live_idx;
drop index if exists documents_one_successor_key;
alter table documents drop constraint if exists documents_supersedes_not_self;
alter table documents drop constraint if exists documents_supersedes_fkey;
alter table documents drop column if exists deleted_at;
alter table documents drop column if exists supersedes_id;
alter table documents drop column if exists version;
