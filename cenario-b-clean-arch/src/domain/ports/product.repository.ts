import { Product } from '../entities/product';

export interface IProductRepository {
  findById(id: string): Promise<Product | null>;
  updateStock(id: string, newStock: number): Promise<void>;
}
