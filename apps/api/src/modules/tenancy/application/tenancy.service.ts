import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { TenantSummary } from '@techmap/contracts';
import { pgErrorCode } from '../../../common/pg-errors';
import { UnitOfWork } from '../../../database/unit-of-work';
import { TenancyRepository } from '../infrastructure/tenancy.repository';
import { slugCandidates } from './slug';

/** What the person typed, plus where the request came from for the audit row. */
export interface CreateCompanyInput {
  name: string;
  slug?: string | undefined;
}

/** The caller, before any tenant exists for them. */
export interface CompanyCaller {
  userId: string;
  email: string;
  requestId: string;
}

export const COMPANY_NAME_MAX = 120;
const OWNER = 'tenant_owner';

/**
 * Creates a company for a signed-in person who has none.
 *
 * This is the only self-service path to a tenant, and it is narrow on purpose: the
 * database function behind it refuses anyone who already belongs to a company or
 * has already created one (ADR-0034), so this service cannot be used to collect
 * tenants. Its job is the part the database should not own: a name a person can
 * read, and the slug the row needs but the product never shows.
 */
@Injectable()
export class TenancyService {
  constructor(
    @Inject(UnitOfWork) private readonly unitOfWork: UnitOfWork | null,
    private readonly repository: TenancyRepository,
  ) {}

  private get db(): UnitOfWork {
    if (!this.unitOfWork) throw new ServiceUnavailableException('Database is not configured');
    return this.unitOfWork;
  }

  async createOwnCompany(caller: CompanyCaller, input: CreateCompanyInput): Promise<TenantSummary> {
    const name = (input.name ?? '').trim();
    if (name === '') {
      throw new BadRequestException({ message: 'A company name is required', code: 'COMPANY_NAME_REQUIRED' });
    }
    if (name.length > COMPANY_NAME_MAX) {
      throw new BadRequestException({
        message: `A company name may be up to ${COMPANY_NAME_MAX} characters`,
        code: 'COMPANY_NAME_TOO_LONG',
      });
    }

    // An explicitly chosen address is used as given; otherwise the derived
    // candidates are tried in order, so a taken slug is a retry, not a refusal.
    const chosen = input.slug?.trim().toLowerCase();
    const candidates = chosen ? [chosen] : slugCandidates(name);

    for (const [index, slug] of candidates.entries()) {
      try {
        const id = await this.db.withUserContext({ sub: caller.userId, email: caller.email }, (client) =>
          this.repository.createForSelf(client, { name, slug, requestId: caller.requestId }),
        );
        return { id, name, slug, role: OWNER };
      } catch (error) {
        const code = pgErrorCode(error);
        const more = index < candidates.length - 1;

        // The derived address is taken: try the next suffix.
        if (code === 'TM002' && more) continue;
        if (code === 'TM002') {
          throw new ConflictException({
            message: 'That company address is already in use. Choose a different one.',
            code: 'COMPANY_SLUG_TAKEN',
          });
        }
        if (code === 'TM001') {
          throw new ConflictException({
            message: 'This account already belongs to a company in TechMap.',
            code: 'TENANT_ALREADY_MEMBER',
          });
        }
        if (code === '22023') {
          throw new BadRequestException({
            message: error instanceof Error ? error.message : 'That company name cannot be used',
            code: 'COMPANY_NAME_INVALID',
          });
        }
        if (code === '42501') {
          throw new ForbiddenException({
            message: 'Your session does not carry the verified identity a company needs. Sign in again.',
            code: 'COMPANY_CREATE_FORBIDDEN',
          });
        }
        throw error;
      }
    }

    throw new ConflictException({
      message: 'That company address is already in use. Choose a different one.',
      code: 'COMPANY_SLUG_TAKEN',
    });
  }
}
