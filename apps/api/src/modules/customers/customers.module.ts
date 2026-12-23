import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { TenantContextService } from '../../auth/tenant-context.service';
import { CustomerService } from './application/customer.service';
import { CustomerRepository } from './infrastructure/customer.repository';
import { CustomersController } from './presentation/customers.controller';

@Module({
  imports: [AuthModule],
  controllers: [CustomersController],
  providers: [CustomerService, CustomerRepository, TenantContextService],
})
export class CustomersModule {}
