import { Injectable } from '@nestjs/common';
import { Customer as PrismaCustomer } from '@prisma/client';
import {
  Customer,
  CustomerType,
} from '../../domain/entities/customer';
import { ICustomerRepository } from '../../domain/ports/customer.repository';
import { PrismaService } from './prisma.service';

export function toDomainCustomer(record: PrismaCustomer): Customer {
  return new Customer(
    record.id,
    record.name,
    record.email,
    record.active,
    record.type as CustomerType,
    record.zipCode,
  );
}

@Injectable()
export class PrismaCustomerRepository implements ICustomerRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<Customer | null> {
    const customer = await this.prisma.customer.findUnique({ where: { id } });
    return customer ? toDomainCustomer(customer) : null;
  }
}
