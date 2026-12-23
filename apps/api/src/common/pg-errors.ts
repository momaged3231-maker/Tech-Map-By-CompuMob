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

/** 23505 unique_violation: the value is already taken in its scope. */
export function isUniqueViolation(error: unknown): boolean {
  return pgErrorCode(error) === '23505';
}

/** 22P02 invalid_text_representation: the value could not be parsed as its type. */
export function isInvalidTextRepresentation(error: unknown): boolean {
  return pgErrorCode(error) === '22P02';
}
