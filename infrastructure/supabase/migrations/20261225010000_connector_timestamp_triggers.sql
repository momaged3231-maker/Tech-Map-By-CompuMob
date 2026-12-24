-- Two triggers that could never fire successfully.
--
-- connector_enrollment_codes and connector_tokens were given the set_updated_at trigger by
-- copy-paste from the tenancy tables, and neither of them has an updated_at column. The trigger
-- body assigns new.updated_at, so every UPDATE on either table failed with
-- `record "new" has no field "updated_at"`.
--
-- That is what made enrollment answer 500: enroll consumes the code (an UPDATE on
-- connector_enrollment_codes) and then records the first sight of the token (an UPDATE on
-- connector_tokens). Both statements threw, the transaction rolled back, and the code stayed
-- unconsumed - which is why a valid code could be tried again and again and never enrol.
--
-- Dropped rather than papered over with two columns nothing reads: a code records when it was
-- used in used_at, and a token records when it was last seen in last_seen_at.
drop trigger if exists connector_enrollment_codes_set_updated_at on connector_enrollment_codes;
drop trigger if exists connector_tokens_set_updated_at on connector_tokens;
