import { Injectable } from '@nestjs/common';
import { Product } from '../../domain/entities/product';
import { IProductRepository } from '../../domain/ports/product.repository';
import { PrismaService } from './prisma.service';

@Injectable()
export class PrismaProductRepository implements IProductRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<Product | null> {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) {
      return null;
    }
    return new Product(
      product.id,
      product.name,
      product.price,
      product.stock,
      product.category,
    );
  }

  async updateStock(id: string, newStock: number): Promise<void> {
    await this.prisma.product.update({
      where: { id },
      data: { stock: newStock },
    });
  }
}
