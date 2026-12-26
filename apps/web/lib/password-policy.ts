/**
 * What the product checks when someone sets a password.
 *
 * Be precise about the scope, because "the product enforces a strong password" is a
 * claim that gets repeated to customers. This checks length, a short list of common
 * passwords, the person's own email address, and obvious sequences. It does not
 * check a breach corpus, does not score entropy, and cannot see the person's
 * previous passwords. It is a floor, not a strength meter.
 *
 * Free of framework imports so it can be unit-tested without booting Next.
 */

export const MIN_PASSWORD_LENGTH = 12;

/**
 * Values a person types when nothing is stopping them. Short on purpose: this is a
 * floor, and a long list would pretend to be a breach check it is not.
 */
const COMMON_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'password1234',
  'passw0rd',
  '123456789012',
  '1234567890123',
  'qwertyuiop',
  'qwerty123456',
  'letmein12345',
  'welcome12345',
  'administrator',
  'changeme1234',
  'iloveyou1234',
  'techmap12345',
  'compumob1234',
  // The demo account's password is written in our own notes, so it is common by
  // definition: anyone reading the notes knows it.
  'techmap-demo-2026',
]);

/** A run of one repeated character, or a straight sequence on the keyboard or in the alphabet. */
function isSimpleSequence(password: string): boolean {
  const lower = password.toLowerCase();
  if (/^(.)\1*$/.test(lower)) return true;
  const sequences = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm'];
  for (const sequence of sequences) {
    for (let start = 0; start + lower.length <= sequence.length; start += 1) {
      if (sequence.slice(start, start + lower.length) === lower) return true;
    }
    for (let start = 0; start + lower.length <= sequence.length; start += 1) {
      const slice = sequence.slice(start, start + lower.length);
      if (slice.split('').reverse().join('') === lower) return true;
    }
  }
  return false;
}

/** Null when the password is acceptable, otherwise what to tell the person. */
export function passwordProblem(password: string, email?: string | null): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower)) {
    return 'That is a common password. Choose something only you would pick.';
  }
  const local = (email ?? '').split('@')[0]?.toLowerCase() ?? '';
  if (local.length >= 3 && lower.includes(local)) {
    return 'Do not use your email address as your password.';
  }
  if (isSimpleSequence(password)) {
    return 'That is a simple sequence. Mix in other characters.';
  }
  return null;
}
