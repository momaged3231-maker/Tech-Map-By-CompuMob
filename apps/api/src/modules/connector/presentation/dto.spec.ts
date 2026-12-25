import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ObservationsDto, StartRunDto } from './dto';

/**
 * The bodies the Windows agent actually sends.
 *
 * The global pipe runs with `whitelist` and `forbidNonWhitelisted`, so a property the DTO does
 * not declare is a 400 - and the agent then keeps the item in its spool and retries it forever.
 * That is exactly what happened: the agent's run report carries `consentId` and
 * `agentClockAtStart`, neither was declared, every scan was refused with
 * "property consentId should not exist", and nothing ever reached a candidate.
 *
 * These are the agent's own shapes, copied from `TechMap.Connector.Core/Api/ApiDtos.cs`. If the
 * two ever drift apart again, this fails instead of the customer's discovery.
 */
describe('connector request bodies from the agent', () => {
  const pipe = { whitelist: true, forbidNonWhitelisted: true };

  it('accepts the run report the agent sends', async () => {
    const body = plainToInstance(StartRunDto, {
      runId: '5b0f5d1e-1f2a-4a3b-9c4d-5e6f708192a3',
      startedAt: '2026-12-25T00:35:37.000Z',
      finishedAt: '2026-12-25T00:37:12.000Z',
      agentVersion: '1.0.0.0',
      consentId: '6ec96263-4400-4983-a669-46d47f0cf404',
      subnets: ['10.0.0.0/24'],
      stats: { hostsProbed: 254, hostsResponding: 6, devicesIdentified: 9, errors: 0 },
      gaps: [{ kind: 'spool_dropped', count: 1, oldestDroppedAt: '2026-12-25T00:00:00.000Z' }],
      agentClockAtStart: '2026-12-25T00:35:37.000Z',
    });

    expect(await validate(body, pipe)).toEqual([]);
  });

  it('accepts the observation batch the agent sends', async () => {
    const body = plainToInstance(ObservationsDto, {
      runId: '5b0f5d1e-1f2a-4a3b-9c4d-5e6f708192a3',
      batchId: '5b0f5d1e-1f2a-4a3b-9c4d-5e6f708192a3-6ec96263-4400-4983-a669-46d47f0cf404',
      observations: [
        {
          observationKey: 'a'.repeat(64),
          kind: 'device',
          deviceKey: 'mac:3c:7c:3f:11:22:33',
          observedAt: '2026-12-25T00:37:12.000Z',
          fields: { mac: '3c:7c:3f:11:22:33', answeredIcmp: 'true', discoveryMethod: 'icmp+arp' },
          source: { address: '10.0.0.1', snmpVersion: 'none', sysObjectId: null, method: 'icmp+arp' },
        },
      ],
    });

    expect(await validate(body, pipe)).toEqual([]);
  });

  it('still refuses a property nobody declared', async () => {
    const body = plainToInstance(StartRunDto, {
      runId: 'run-1',
      startedAt: '2026-12-25T00:35:37.000Z',
      agentVersion: '1.0.0.0',
      somethingElse: true,
    });

    const errors = await validate(body, pipe);

    expect(errors.flatMap((error) => Object.keys(error.constraints ?? {}))).toContain(
      'whitelistValidation',
    );
  });
});
