/**
 * The address plan of one segment, computed with no database in it.
 *
 * Every address in the block gets exactly one state, and the four states are the four
 * questions a person asks when they pick an address: is something using it (and what), is it
 * free, are two things fighting over it, or is it not assignable at all. The segment's
 * gateway counts as used by definition, because a gateway that reads "free" is how somebody
 * gives it to a camera.
 *
 * The grid is IPv4 only. An IPv6 block has more addresses than a list can show and than a
 * JavaScript number can count, so an IPv6 segment reports the addresses people recorded and
 * says so rather than pretending to enumerate it.
 */

export type AddressState = 'used' | 'free' | 'conflicting' | 'reserved';

export interface AddressClaim {
  interfaceId: string;
  interfaceName: string;
  assetId: string;
  assetTag: string;
  assetName: string;
  /** Set when the person who recorded this address was told it was already in use. */
  acknowledgedAt: string | null;
}

export interface RecordedAddress {
  address: string;
  claim: AddressClaim;
}

export interface AddressEntry {
  address: string;
  state: AddressState;
  claims: AddressClaim[];
  /** True when this address is the segment's gateway and nothing claims it. */
  isGateway: boolean;
}

export interface AddressPlan {
  cidr: string;
  family: 4 | 6;
  totalAddresses: number | null;
  usableAddresses: number | null;
  counts: { used: number; conflicting: number; reserved: number; free: number | null };
  entries: AddressEntry[];
  /** True when the block is too large to list every address and only the taken ones show. */
  truncated: boolean;
  note: string | null;
}

/** A /20 and up. Larger blocks are summarised rather than listed. */
export const MAX_LISTED_ADDRESSES = 4096;

interface V4Block {
  base: bigint;
  size: bigint;
  prefix: number;
}

export function parseV4Cidr(cidr: string): V4Block | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(cidr.trim());
  if (!match) return null;
  const octets = match.slice(1, 5).map(Number);
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return null;
  const prefix = Number(match[5]);
  if (prefix < 0 || prefix > 32) return null;
  const value = octets.reduce((acc, octet) => (acc << 8n) + BigInt(octet), 0n);
  const size = 1n << BigInt(32 - prefix);
  const base = (value / size) * size;
  return { base, size, prefix };
}

function formatV4(value: bigint): string {
  const octet = (shift: bigint) => Number((value >> shift) & 255n);
  return `${octet(24n)}.${octet(16n)}.${octet(8n)}.${octet(0n)}`;
}

function normalise(address: string): string {
  return address.includes('/') ? address.slice(0, address.indexOf('/')) : address;
}

export function buildAddressPlan(input: {
  cidr: string;
  gateway: string | null;
  recorded: RecordedAddress[];
}): AddressPlan {
  const family: 4 | 6 = input.cidr.includes(':') ? 6 : 4;
  const gateway = input.gateway ? normalise(input.gateway) : null;

  const byAddress = new Map<string, AddressClaim[]>();
  for (const row of input.recorded) {
    const key = normalise(row.address);
    const claims = byAddress.get(key) ?? [];
    claims.push(row.claim);
    byAddress.set(key, claims);
  }

  if (family === 6) {
    const entries: AddressEntry[] = [...byAddress.entries()].map(([address, claims]) => ({
      address,
      state: claims.length > 1 ? 'conflicting' : 'used',
      claims,
      isGateway: gateway === address,
    }));
    return {
      cidr: input.cidr,
      family,
      totalAddresses: null,
      usableAddresses: null,
      counts: {
        used: entries.filter((entry) => entry.state === 'used').length,
        conflicting: entries.filter((entry) => entry.state === 'conflicting').length,
        reserved: 0,
        free: null,
      },
      entries,
      truncated: true,
      note:
        'This is an IPv6 block, so the plan lists the addresses people recorded rather than every address in the block.',
    };
  }

  const block = parseV4Cidr(input.cidr);
  if (!block) {
    return {
      cidr: input.cidr,
      family,
      totalAddresses: null,
      usableAddresses: null,
      counts: { used: 0, conflicting: 0, reserved: 0, free: null },
      entries: [],
      truncated: false,
      note: 'That subnet is not a CIDR block the plan can read.',
    };
  }

  // A /31 and a /32 have no network or broadcast address to reserve (RFC 3021), and neither
  // does anything with a prefix longer than 30.
  const reserveNetworkAndBroadcast = block.prefix <= 30;
  const reservedAddresses = new Set<string>();
  if (reserveNetworkAndBroadcast) {
    reservedAddresses.add(formatV4(block.base));
    reservedAddresses.add(formatV4(block.base + block.size - 1n));
  }

  const total = Number(block.size);
  const reserved = reservedAddresses.size;

  let used = 0;
  let conflicting = 0;
  for (const [address, claims] of byAddress) {
    if (claims.length > 1) conflicting += 1;
    else if (claims.length === 1 && !reservedAddresses.has(address)) used += 1;
  }
  // The gateway is used by definition, unless something already claims it or it is one of
  // the two addresses the block cannot assign.
  if (gateway && !byAddress.has(gateway) && !reservedAddresses.has(gateway)) used += 1;

  const usable = total - reserved;
  const free = Math.max(0, usable - used - conflicting);

  const listEverything = block.size <= BigInt(MAX_LISTED_ADDRESSES);
  const entries: AddressEntry[] = [];

  for (let offset = 0n; offset < block.size; offset += 1n) {
    const address = formatV4(block.base + offset);
    const claims = byAddress.get(address) ?? [];
    const isGateway = gateway === address;
    const state: AddressState = reservedAddresses.has(address)
      ? 'reserved'
      : claims.length > 1
        ? 'conflicting'
        : claims.length === 1 || isGateway
          ? 'used'
          : 'free';
    // A large block is summarised: free addresses are the whole point of the block being
    // large, so listing thousands of them buries the ones that matter.
    if (!listEverything && state === 'free') continue;
    entries.push({ address, state, claims, isGateway });
  }

  return {
    cidr: input.cidr,
    family,
    totalAddresses: total,
    usableAddresses: usable,
    counts: { used, conflicting, reserved, free },
    entries,
    truncated: !listEverything,
    note: listEverything
      ? null
      : `This block has ${total} addresses, so the plan lists the ones that are taken, reserved or in conflict and counts the rest.`,
  };
}
