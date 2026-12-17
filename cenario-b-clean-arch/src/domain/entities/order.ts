import { Customer } from './customer';
import { OrderItem } from './order-item';

export type OrderStatus = 'PENDING' | 'PAID' | 'CANCELLED';

export class Order {
  constructor(
    public readonly id: string,
    public readonly customerId: string,
    public readonly couponId: string | null,
    public readonly total: number,
    public readonly shippingCost: number,
    public readonly status: OrderStatus,
    public readonly paymentTransactionId: string | null,
    public readonly refundTransactionId: string | null,
    public readonly cancelledAt: Date | null,
    public readonly customer: Customer,
    public readonly items: OrderItem[],
  ) {}

  isPaid(): boolean {
    return this.status === 'PAID';
  }

  canBeCancelled(): boolean {
    return this.isPaid();
  }

  cancel(refundTransactionId: string, cancelledAt: Date): Order {
    return new Order(
      this.id,
      this.customerId,
      this.couponId,
      this.total,
      this.shippingCost,
      'CANCELLED',
      this.paymentTransactionId,
      refundTransactionId,
      cancelledAt,
      this.customer,
      this.items,
    );
  }

  withId(id: string): Order {
    return new Order(
      id,
      this.customerId,
      this.couponId,
      this.total,
      this.shippingCost,
      this.status,
      this.paymentTransactionId,
      this.refundTransactionId,
      this.cancelledAt,
      this.customer,
      this.items,
    );
  }
}
