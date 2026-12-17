import { Injectable } from '@nestjs/common';
import {
  Customer as PrismaCustomer,
  Order as PrismaOrder,
  OrderItem as PrismaOrderItem,
} from '@prisma/client';
import { CustomerType } from '../../domain/entities/customer';
import { OrderItem } from '../../domain/entities/order-item';
import { Order, OrderStatus } from '../../domain/entities/order';
import { IOrderRepository } from '../../domain/ports/order.repository';
import { toDomainCustomer } from './prisma-customer.repository';
import { PrismaService } from './prisma.service';

type OrderWithRelations = PrismaOrder & {
  customer: PrismaCustomer;
  items: PrismaOrderItem[];
};

function toDomainOrder(record: OrderWithRelations): Order {
  return new Order(
    record.id,
    record.customerId,
    record.couponId,
    record.total,
    record.shippingCost,
    record.status as OrderStatus,
    record.paymentTransactionId,
    record.refundTransactionId,
    record.cancelledAt,
    toDomainCustomer(record.customer),
    record.items.map(
      (item) =>
        new OrderItem(
          item.productId,
          item.quantity,
          item.price,
          item.id,
          item.orderId,
        ),
    ),
  );
}

@Injectable()
export class PrismaOrderRepository implements IOrderRepository {
  constructor(private readonly prisma: PrismaService) {}

  async save(order: Order): Promise<Order> {
    const created = await this.prisma.order.create({
      data: {
        customerId: order.customerId,
        couponId: order.couponId,
        total: order.total,
        shippingCost: order.shippingCost,
        status: order.status,
        paymentTransactionId: order.paymentTransactionId,
        items: {
          create: order.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            price: item.price,
          })),
        },
      },
      include: {
        customer: true,
        items: true,
      },
    });
    return toDomainOrder(created);
  }

  async findById(id: string): Promise<Order | null> {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        customer: true,
        items: true,
      },
    });
    return order ? toDomainOrder(order) : null;
  }

  async update(order: Order): Promise<void> {
    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        total: order.total,
        shippingCost: order.shippingCost,
        status: order.status,
        paymentTransactionId: order.paymentTransactionId,
        refundTransactionId: order.refundTransactionId,
        cancelledAt: order.cancelledAt,
      },
    });
  }
}
