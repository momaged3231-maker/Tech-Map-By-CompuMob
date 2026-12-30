import { ForbiddenException } from '@nestjs/common';

/**
 * The second factor is a setting the person owns (ADR-0035).
 *
 * Off by default for every account, including accounts that already enrolled a factor:
 * nothing asks for a code until somebody turns it on for themselves. When it is on, a
 * session that has not presented a factor is refused with MFA_REQUIRED, which is the code
 * the product's screens already understand, and the two-factor screen either challenges an
 * existing factor or enrols a new one.
 *
 * The rule used to key off the role (owner and admin always). That is what the product
 * owner replaced on 2026-12-31: "it takes time and the system should be easy".
 */
export function assertSecondFactorSatisfied(required: boolean, aal: 'aal1' | 'aal2'): void {
  if (required && aal !== 'aal2') {
    throw new ForbiddenException({ message: 'Second factor required', code: 'MFA_REQUIRED' });
  }
}

/** What the caller needs to know to render the setting: whether they are asked, and at what level. */
export function secondFactorSatisfied(required: boolean, aal: 'aal1' | 'aal2'): boolean {
  return !required || aal === 'aal2';
}
