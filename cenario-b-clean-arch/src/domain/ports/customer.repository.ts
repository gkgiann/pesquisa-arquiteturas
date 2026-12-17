import { Customer } from '../entities/customer';

export interface ICustomerRepository {
  findById(id: string): Promise<Customer | null>;
}
