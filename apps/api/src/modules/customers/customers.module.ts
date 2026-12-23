import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { RequestContextFactory } from '../../auth/request-context.factory';
import { TenantContextService } from '../../auth/tenant-context.service';
import { CustomerService } from './application/customer.service';
import { CustomerRepository } from './infrastructure/customer.repository';
import { CustomersController } from './presentation/customers.controller';

@Module({
  imports: [AuthModule],
  controllers: [CustomersController],
  providers: [CustomerService, CustomerRepository, TenantContextService, RequestContextFactory],
})
export class CustomersModule {}
