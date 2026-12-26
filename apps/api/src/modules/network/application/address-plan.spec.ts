import { MAX_LISTED_ADDRESSES, buildAddressPlan, parseV4Cidr, type RecordedAddress } from './address-plan';

/**
 * The plan, over exact blocks.
 *
 * The four states are the whole feature, so each one is asserted against a block small enough
 * to read: a /29 with a gateway, a duplicate, a reserved pair and the rest free.
 */

const claim = (assetTag: string, interfaceName = 'eth0') => ({
  interfaceId: `if-${assetTag}`,
  interfaceName,
  assetId: `asset-${assetTag}`,
  assetTag,
  assetName: `Device ${assetTag}`,
  acknowledgedAt: null,
});

describe('buildAddressPlan', () => {
  it('reads a CIDR block, and refuses one that is not', () => {
    expect(parseV4Cidr('10.20.30.0/24')).toMatchObject({ prefix: 24, size: 256n });
    expect(parseV4Cidr('10.20.30.7/24')).toMatchObject({ base: 0x0a141e00n });
    expect(parseV4Cidr('10.20.30.0/33')).toBeNull();
    expect(parseV4Cidr('nonsense')).toBeNull();
  });

  it('marks the network and broadcast addresses reserved, the gateway used, and the rest free', () => {
    const plan = buildAddressPlan({
      cidr: '10.20.30.0/29',
      gateway: '10.20.30.1',
      recorded: [],
    });

    expect(plan.counts).toEqual({ used: 1, conflicting: 0, reserved: 2, free: 5 });
    expect(plan.usableAddresses).toBe(6);
    expect(plan.entries.find((entry) => entry.address === '10.20.30.0')?.state).toBe('reserved');
    expect(plan.entries.find((entry) => entry.address === '10.20.30.7')?.state).toBe('reserved');
    const gateway = plan.entries.find((entry) => entry.address === '10.20.30.1');
    expect(gateway?.state).toBe('used');
    expect(gateway?.isGateway).toBe(true);
    expect(plan.entries.find((entry) => entry.address === '10.20.30.2')?.state).toBe('free');
  });

  it('shows who holds a used address, and calls two holders a conflict', () => {
    const recorded: RecordedAddress[] = [
      { address: '10.20.30.2', claim: claim('TM-000001') },
      { address: '10.20.30.3', claim: claim('TM-000002') },
      { address: '10.20.30.3', claim: claim('TM-000003', 'eth1') },
    ];

    const plan = buildAddressPlan({ cidr: '10.20.30.0/29', gateway: '10.20.30.1', recorded });

    const used = plan.entries.find((entry) => entry.address === '10.20.30.2');
    expect(used?.state).toBe('used');
    expect(used?.claims.map((row) => row.assetTag)).toEqual(['TM-000001']);

    const conflict = plan.entries.find((entry) => entry.address === '10.20.30.3');
    expect(conflict?.state).toBe('conflicting');
    expect(conflict?.claims).toHaveLength(2);
    expect(plan.counts).toEqual({ used: 2, conflicting: 1, reserved: 2, free: 3 });
  });

  it('does not double-count a gateway that an interface already records', () => {
    const plan = buildAddressPlan({
      cidr: '10.20.30.0/29',
      gateway: '10.20.30.1',
      recorded: [{ address: '10.20.30.1', claim: claim('TM-000010') }],
    });

    expect(plan.counts.used).toBe(1);
    expect(plan.entries.find((entry) => entry.address === '10.20.30.1')?.claims).toHaveLength(1);
  });

  it('treats a /31 as two usable addresses, with nothing reserved', () => {
    const plan = buildAddressPlan({ cidr: '10.0.0.0/31', gateway: null, recorded: [] });
    expect(plan.counts).toEqual({ used: 0, conflicting: 0, reserved: 0, free: 2 });
  });

  it('summarises a block too large to list, and still counts it', () => {
    const plan = buildAddressPlan({
      cidr: '10.20.0.0/16',
      gateway: '10.20.0.1',
      recorded: [{ address: '10.20.5.9', claim: claim('TM-000020') }],
    });

    expect(plan.truncated).toBe(true);
    expect(plan.totalAddresses).toBe(65536);
    expect(plan.counts).toEqual({ used: 2, conflicting: 0, reserved: 2, free: 65532 });
    // Only what is taken is listed, so the list is short and the numbers carry the rest.
    // The two addresses the block cannot assign, the gateway, and the one that is used.
    expect(plan.entries.map((entry) => entry.address)).toEqual([
      '10.20.0.0',
      '10.20.0.1',
      '10.20.5.9',
      '10.20.255.255',
    ]);
    expect(plan.note).toContain('65536 addresses');
  });

  it('lists every address of a block at the listing limit', () => {
    const plan = buildAddressPlan({ cidr: '10.20.16.0/20', gateway: null, recorded: [] });
    expect(plan.totalAddresses).toBe(MAX_LISTED_ADDRESSES);
    expect(plan.entries).toHaveLength(MAX_LISTED_ADDRESSES);
    expect(plan.truncated).toBe(false);
  });

  it('lists recorded IPv6 addresses instead of pretending to enumerate the block', () => {
    const plan = buildAddressPlan({
      cidr: '2001:db8::/64',
      gateway: null,
      recorded: [{ address: '2001:db8::5', claim: claim('TM-000030') }],
    });

    expect(plan.family).toBe(6);
    expect(plan.entries).toHaveLength(1);
    expect(plan.counts.used).toBe(1);
    expect(plan.note).toContain('IPv6');
  });
});
