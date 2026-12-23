/**
 * Postgres error codes this API reacts to. Keeping them in one place stops each
 * module from inventing its own reading of the same failure.
 */
export function pgErrorCode(error: unknown): string | undefined {
  return (error as { code?: string }).code;
}

/** 23503 foreign_key_violation: the referenced row is missing or out of scope. */
export function isForeignKeyViolation(error: unknown): boolean {
  return pgErrorCode(error) === '23503';
}

/** 23514 check_violation: a check constraint, including the location tree guard. */
export function isCheckViolation(error: unknown): boolean {
  return pgErrorCode(error) === '23514';
}
