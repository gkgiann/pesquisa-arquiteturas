import { Coupon } from '../../../domain/entities/coupon';
import { OrderItem } from '../../../domain/entities/order-item';
import { Order } from '../../../domain/entities/order';
import { Product } from '../../../domain/entities/product';
import { InvalidCouponException } from '../../../domain/exceptions/coupon.exceptions';
import {
  CustomerInactiveException,
  CustomerNotFoundException,
} from '../../../domain/exceptions/customer.exceptions';
import {
  FraudDetectedException,
  PaymentRefusedException,
  ShippingQuoteException,
} from '../../../domain/exceptions/payment.exceptions';
import {
  InsufficientStockException,
  ProductNotFoundException,
} from '../../../domain/exceptions/product.exceptions';
import { IAntiFraudService } from '../../../domain/ports/antifraud.service';
import { ICouponRepository } from '../../../domain/ports/coupon.repository';
import { ICustomerRepository } from '../../../domain/ports/customer.repository';
import { IEmailService } from '../../../domain/ports/email.service';
import { IOrderRepository } from '../../../domain/ports/order.repository';
import { IPaymentGateway } from '../../../domain/ports/payment.gateway';
import { IProductRepository } from '../../../domain/ports/product.repository';
import { IShippingService } from '../../../domain/ports/shipping.service';
import { CheckoutInput } from './checkout.input';
import { CheckoutOutput } from './checkout.output';

const VIP_DISCOUNT = 0.9;
const FREE_SHIPPING_THRESHOLD = 500;

interface SelectedItem {
  product: Product;
  quantity: number;
}

export class CheckoutUseCase {
  constructor(
    private readonly customerRepository: ICustomerRepository,
    private readonly productRepository: IProductRepository,
    private readonly couponRepository: ICouponRepository,
    private readonly orderRepository: IOrderRepository,
    private readonly paymentGateway: IPaymentGateway,
    private readonly shippingService: IShippingService,
    private readonly antiFraudService: IAntiFraudService,
    private readonly emailService: IEmailService,
  ) {}

  async execute(input: CheckoutInput): Promise<CheckoutOutput> {
    const customer = await this.customerRepository.findById(input.customerId);
    if (!customer) {
      throw new CustomerNotFoundException();
    }
    if (!customer.isActive()) {
      throw new CustomerInactiveException();
    }

    const selectedItems: SelectedItem[] = [];
    for (const item of input.items) {
      const product = await this.productRepository.findById(item.productId);
      if (!product) {
        throw new ProductNotFoundException();
      }
      if (!product.hasStock(item.quantity)) {
        throw new InsufficientStockException();
      }
      selectedItems.push({ product, quantity: item.quantity });
    }

    const subtotal = selectedItems.reduce(
      (sum, item) => sum + item.product.price * item.quantity,
      0,
    );

    const subtotalAfterVip = customer.isVip()
      ? subtotal * VIP_DISCOUNT
      : subtotal;

    let coupon: Coupon | null = null;
    let totalAfterDiscount = subtotalAfterVip;

    if (input.couponCode) {
      coupon = await this.couponRepository.findByCode(input.couponCode);
      if (!coupon || !coupon.isValid()) {
        throw new InvalidCouponException();
      }
      if (coupon.minOrderValue > subtotalAfterVip) {
        throw new InvalidCouponException();
      }
      if (coupon.vipOnly && !customer.isVip()) {
        throw new InvalidCouponException();
      }
      if (
        coupon.category !== null &&
        selectedItems.some(
          (item) => item.product.category !== coupon?.category,
        )
      ) {
        throw new InvalidCouponException();
      }

      const discount = coupon.calculateDiscount(subtotalAfterVip);
      totalAfterDiscount = Math.max(0, subtotalAfterVip - discount);
    }

    let shippingQuote: { cost: number; estimatedDays: number };
    try {
      shippingQuote = await this.shippingService.quote(
        customer.zipCode,
        input.items,
      );
    } catch {
      throw new ShippingQuoteException();
    }

    const shippingCost =
      totalAfterDiscount >= FREE_SHIPPING_THRESHOLD ? 0 : shippingQuote.cost;
    const totalFinal = totalAfterDiscount + shippingCost;

    const antiFraud = await this.antiFraudService.check(
      customer.id,
      totalFinal,
    );
    if (!antiFraud.approved) {
      throw new FraudDetectedException();
    }

    const payment = await this.paymentGateway.processPayment(
      totalFinal,
      input.paymentData.cardNumber,
    );
    if (payment.status !== 'PAID') {
      throw new PaymentRefusedException();
    }

    for (const item of selectedItems) {
      const updatedProduct = item.product.withdrawStock(item.quantity);
      await this.productRepository.updateStock(
        updatedProduct.id,
        updatedProduct.stock,
      );
    }

    const orderItems = selectedItems.map(
      (item) =>
        new OrderItem(
          item.product.id,
          item.quantity,
          item.product.price,
        ),
    );

    const order = new Order(
      '',
      customer.id,
      coupon?.id ?? null,
      totalFinal,
      shippingCost,
      'PAID',
      payment.transactionId,
      null,
      null,
      customer,
      orderItems,
    );

    const savedOrder = await this.orderRepository.save(order);
    await this.emailService.sendOrderConfirmation(
      customer.email,
      savedOrder.id,
      totalFinal,
    );

    return {
      orderId: savedOrder.id,
      status: 'PAID',
      total: totalFinal,
    };
  }
}
