import { ForbiddenException } from '@nestjs/common';
import { assertSecondFactorSatisfied, secondFactorSatisfied } from './mfa.policy';

describe('second factor policy (unit)', () => {
  it('asks nobody who has the setting off, whatever their level or role', () => {
    expect(() => assertSecondFactorSatisfied(false, 'aal1')).not.toThrow();
    expect(secondFactorSatisfied(false, 'aal1')).toBe(true);
  });

  it('refuses an aal1 session once the person has turned it on', () => {
    try {
      assertSecondFactorSatisfied(true, 'aal1');
      throw new Error('should have thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenException);
      const response = (error as ForbiddenException).getResponse() as { code?: string };
      expect(response.code).toBe('MFA_REQUIRED');
    }
  });

  it('accepts aal2 when it is on', () => {
    expect(() => assertSecondFactorSatisfied(true, 'aal2')).not.toThrow();
    expect(secondFactorSatisfied(true, 'aal2')).toBe(true);
  });
});
