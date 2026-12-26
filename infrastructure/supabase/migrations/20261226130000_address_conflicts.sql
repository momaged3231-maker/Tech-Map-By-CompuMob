-- Recording an address that something else already has.
--
-- The address plan shows a conflict when two interfaces claim one address, and a conflict is
-- allowed to exist: a network that was documented from two sources will have them, and
-- hiding them would be the wrong answer. What must not happen is a duplicate arriving
-- silently. So the API refuses the write, names the interface that already has the address,
-- and records `conflict_acknowledged_at` when a person says "I know, record it anyway".
--
-- The index exists because that check runs on every address written, and without it the
-- check is a sequential scan of every address in the tenant.

alter table interface_addresses
  add column if not exists conflict_acknowledged_at timestamptz;

comment on column interface_addresses.conflict_acknowledged_at is
  'Set when this address was recorded even though another interface already had it, so the plan can say the conflict was seen and accepted rather than missed.';

create index if not exists interface_addresses_tenant_address_idx
  on interface_addresses (tenant_id, address);
