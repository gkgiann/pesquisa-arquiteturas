import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import {
  Coupon,
  Customer,
  Order,
  OrderItem,
  Product,
} from '@prisma/client';
import { CheckoutInputDto } from './dto/checkout-input.dto';
import { CheckoutOutputDto } from './dto/checkout-output.dto';
import { CancelOrderOutputDto } from './dto/cancel-order-output.dto';
import { EmailService } from './email.service';
import { PrismaService } from './prisma.service';
import {
  CustomerInactiveException,
  CustomerNotFoundException,
  FraudDetectedException,
  InsufficientStockException,
  InvalidCouponException,
  InvalidOrderStatusException,
  OrderNotFoundException,
  PaymentRefusedException,
  ProductNotFoundException,
  RefundFailedException,
  ShippingQuoteException,
} from './exceptions/order.exception';

const PAYMENT_URL = 'https://api.gateway.com/process';
const REFUND_URL = 'https://api.gateway.com/refund';
const SHIPPING_URL = 'https://api.shipping.com/quote';
const ANTIFRAUD_URL = 'https://api.antifraud.com/check';

const VIP_DISCOUNT = 0.9;
const FREE_SHIPPING_THRESHOLD = 500;

interface ResolvedItem {
  product: Product;
  quantity: number;
}

type OrderWithItemsAndCustomer = Order & {
  items: OrderItem[];
  customer: Customer;
};

@Injectable()
export class OrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly httpService: HttpService,
    private readonly emailService: EmailService,
  ) {}

  async checkout(input: CheckoutInputDto): Promise<CheckoutOutputDto> {
    const customer = await this.findCustomer(input.customerId);
    const items = await this.resolveItems(input);

    const subtotal = items.reduce(
      (sum, item) => sum + item.product.price * item.quantity,
      0,
    );
    const subtotalAfterVip =
      customer.type === 'VIP' ? subtotal * VIP_DISCOUNT : subtotal;

    const coupon = input.couponCode
      ? await this.validateCoupon(input.couponCode, subtotalAfterVip, customer, items)
      : null;

    const totalAfterDiscount = this.applyCoupon(coupon, subtotalAfterVip);
    const shippingCost = await this.quoteShipping(
      customer,
      input,
      totalAfterDiscount,
    );
    const total = totalAfterDiscount + shippingCost;

    await this.checkFraud(customer.id, total);
    const payment = await this.processPayment(total, input.paymentData.cardNumber);

    for (const item of items) {
      await this.prisma.product.update({
        where: { id: item.product.id },
        data: { stock: { decrement: item.quantity } },
      });
    }

    const order = await this.prisma.order.create({
      data: {
        customerId: customer.id,
        couponId: coupon?.id,
        total,
        shippingCost,
        status: 'PAID',
        paymentTransactionId: payment.transactionId,
        items: {
          create: items.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            price: item.product.price,
          })),
        },
      },
    });

    await this.emailService.sendOrderConfirmation(customer.email, order.id, total);

    return { orderId: order.id, status: 'PAID', total };
  }

  async cancel(orderId: string): Promise<CancelOrderOutputDto> {
    const order = (await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true, customer: true },
    })) as OrderWithItemsAndCustomer | null;

    if (!order) {
      throw new OrderNotFoundException();
    }

    if (order.status !== 'PAID') {
      throw new InvalidOrderStatusException();
    }

    let refund: { success: boolean; refundId: string };
    try {
      const response = await firstValueFrom(
        this.httpService.post<{ success: boolean; refundId: string }>(REFUND_URL, {
          transactionId: order.paymentTransactionId,
          amount: order.total,
        }),
      );
      refund = response.data;
    } catch {
      throw new RefundFailedException();
    }

    if (!refund.success) {
      throw new RefundFailedException();
    }

    for (const item of order.items) {
      await this.prisma.product.update({
        where: { id: item.productId },
        data: { stock: { increment: item.quantity } },
      });
    }

    await this.prisma.order.update({
      where: { id: order.id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        refundTransactionId: refund.refundId,
      },
    });

    await this.emailService.sendOrderCancellation(
      order.customer.email,
      order.id,
      order.total,
    );

    return { orderId: order.id, status: 'CANCELLED' };
  }

  private async findCustomer(customerId: string): Promise<Customer> {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
    });

    if (!customer) {
      throw new CustomerNotFoundException();
    }

    if (!customer.active) {
      throw new CustomerInactiveException();
    }

    return customer;
  }

  private async resolveItems(input: CheckoutInputDto): Promise<ResolvedItem[]> {
    const items: ResolvedItem[] = [];

    for (const item of input.items) {
      const product = await this.prisma.product.findUnique({
        where: { id: item.productId },
      });

      if (!product) {
        throw new ProductNotFoundException();
      }

      if (product.stock < item.quantity) {
        throw new InsufficientStockException();
      }

      items.push({ product, quantity: item.quantity });
    }

    return items;
  }

  private async validateCoupon(
    code: string,
    subtotalAfterVip: number,
    customer: Customer,
    items: ResolvedItem[],
  ): Promise<Coupon> {
    const coupon = await this.prisma.coupon.findUnique({ where: { code } });

    if (!coupon || !coupon.active || coupon.expiresAt < new Date()) {
      throw new InvalidCouponException();
    }

    if (coupon.minOrderValue > subtotalAfterVip) {
      throw new InvalidCouponException();
    }

    if (coupon.vipOnly && customer.type !== 'VIP') {
      throw new InvalidCouponException();
    }

    if (
      coupon.category &&
      items.some((item) => item.product.category !== coupon.category)
    ) {
      throw new InvalidCouponException();
    }

    return coupon;
  }

  private applyCoupon(coupon: Coupon | null, subtotalAfterVip: number): number {
    if (!coupon) {
      return subtotalAfterVip;
    }

    const discount =
      coupon.type === 'PERCENTAGE'
        ? subtotalAfterVip * (coupon.discount / 100)
        : coupon.discount;

    return Math.max(0, subtotalAfterVip - discount);
  }

  private async quoteShipping(
    customer: Customer,
    input: CheckoutInputDto,
    totalAfterDiscount: number,
  ): Promise<number> {
    let quote: { cost: number; estimatedDays: number };
    try {
      const response = await firstValueFrom(
        this.httpService.post<{ cost: number; estimatedDays: number }>(
          SHIPPING_URL,
          {
            zipCode: customer.zipCode,
            items: input.items.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
            })),
          },
        ),
      );
      quote = response.data;
    } catch {
      throw new ShippingQuoteException();
    }

    return totalAfterDiscount >= FREE_SHIPPING_THRESHOLD ? 0 : quote.cost;
  }

  private async checkFraud(customerId: string, amount: number): Promise<void> {
    const response = await firstValueFrom(
      this.httpService.post<{ approved: boolean }>(ANTIFRAUD_URL, {
        customerId,
        amount,
      }),
    );

    if (!response.data.approved) {
      throw new FraudDetectedException();
    }
  }

  private async processPayment(
    amount: number,
    cardNumber: string,
  ): Promise<{ status: string; transactionId: string }> {
    const response = await firstValueFrom(
      this.httpService.post<{ status: string; transactionId: string }>(
        PAYMENT_URL,
        { amount, cardNumber },
      ),
    );

    if (response.data.status !== 'PAID') {
      throw new PaymentRefusedException();
    }

    return response.data;
  }
}
