import {
  InvalidOrderStatusException,
  OrderNotFoundException,
} from '../../../domain/exceptions/order.exceptions';
import { RefundFailedException } from '../../../domain/exceptions/payment.exceptions';
import { IEmailService } from '../../../domain/ports/email.service';
import { IOrderRepository } from '../../../domain/ports/order.repository';
import { IPaymentGateway } from '../../../domain/ports/payment.gateway';
import { IProductRepository } from '../../../domain/ports/product.repository';
import { CancelOrderInput } from './cancel-order.input';
import { CancelOrderOutput } from './cancel-order.output';

export class CancelOrderUseCase {
  constructor(
    private readonly orderRepository: IOrderRepository,
    private readonly productRepository: IProductRepository,
    private readonly paymentGateway: IPaymentGateway,
    private readonly emailService: IEmailService,
  ) {}

  async execute(input: CancelOrderInput): Promise<CancelOrderOutput> {
    const order = await this.orderRepository.findById(input.orderId);
    if (!order) {
      throw new OrderNotFoundException();
    }
    if (!order.canBeCancelled()) {
      throw new InvalidOrderStatusException();
    }

    const refund = await this.paymentGateway.refund(
      order.paymentTransactionId ?? '',
      order.total,
    );
    if (!refund.success) {
      throw new RefundFailedException();
    }

    for (const item of order.items) {
      const product = await this.productRepository.findById(item.productId);
      if (product) {
        const updatedProduct = product.restoreStock(item.quantity);
        await this.productRepository.updateStock(
          updatedProduct.id,
          updatedProduct.stock,
        );
      }
    }

    const cancelledOrder = order.cancel(refund.refundId, new Date());
    await this.orderRepository.update(cancelledOrder);
    await this.emailService.sendOrderCancellation(
      order.customer.email,
      order.id,
      order.total,
    );

    return {
      orderId: order.id,
      status: 'CANCELLED',
    };
  }
}
