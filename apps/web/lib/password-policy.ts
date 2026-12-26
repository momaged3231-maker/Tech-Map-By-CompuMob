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

/**
 * A run of one repeated character, or a straight run up or down the digits, the
 * alphabet or a keyboard row. Written as a walk rather than a substring test because
 * a password that wraps ("012345678901") is the same habit as one that does not.
 */
function isSimpleSequence(password: string): boolean {
  const lower = password.toLowerCase();
  if (lower.length < 3) return false;
  if (/^(.)\1*$/.test(lower)) return true;
  const rows = ['0123456789', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  for (const row of rows) {
    for (const step of [1, -1]) {
      let walks = true;
      for (let i = 1; i < lower.length; i += 1) {
        const previous = row.indexOf(lower[i - 1] ?? '');
        const next = row.indexOf(lower[i] ?? '');
        if (previous === -1 || next === -1) {
          walks = false;
          break;
        }
        const moved = (next - previous + row.length) % row.length;
        if (moved !== (step + row.length) % row.length) {
          walks = false;
          break;
        }
      }
      if (walks) return true;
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
