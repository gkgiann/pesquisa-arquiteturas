import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { CancelOrderUseCase } from './application/use-cases/cancel-order/cancel-order.use-case';
import { CheckoutUseCase } from './application/use-cases/checkout/checkout.use-case';
import { IAntiFraudService } from './domain/ports/antifraud.service';
import { ICouponRepository } from './domain/ports/coupon.repository';
import { ICustomerRepository } from './domain/ports/customer.repository';
import { IEmailService } from './domain/ports/email.service';
import { IOrderRepository } from './domain/ports/order.repository';
import { IPaymentGateway } from './domain/ports/payment.gateway';
import { IProductRepository } from './domain/ports/product.repository';
import { IShippingService } from './domain/ports/shipping.service';
import { EmailAdapter } from './infra/email/email.adapter';
import { EmailService } from './infra/email/email.service';
import { AntiFraudAdapter } from './infra/http/antifraud.adapter';
import { PaymentGatewayAdapter } from './infra/http/payment-gateway.adapter';
import { ShippingAdapter } from './infra/http/shipping.adapter';
import { PrismaCouponRepository } from './infra/persistence/prisma-coupon.repository';
import { PrismaCustomerRepository } from './infra/persistence/prisma-customer.repository';
import { PrismaOrderRepository } from './infra/persistence/prisma-order.repository';
import { PrismaProductRepository } from './infra/persistence/prisma-product.repository';
import { PrismaService } from './infra/persistence/prisma.service';
import { OrderController } from './presentation/order.controller';

@Module({
  imports: [HttpModule.register({})],
  controllers: [OrderController],
  providers: [
    PrismaService,
    EmailService,
    {
      provide: 'ICustomerRepository',
      useClass: PrismaCustomerRepository,
    },
    {
      provide: 'IProductRepository',
      useClass: PrismaProductRepository,
    },
    {
      provide: 'ICouponRepository',
      useClass: PrismaCouponRepository,
    },
    {
      provide: 'IOrderRepository',
      useClass: PrismaOrderRepository,
    },
    {
      provide: 'IPaymentGateway',
      useClass: PaymentGatewayAdapter,
    },
    {
      provide: 'IShippingService',
      useClass: ShippingAdapter,
    },
    {
      provide: 'IAntiFraudService',
      useClass: AntiFraudAdapter,
    },
    {
      provide: 'IEmailService',
      useClass: EmailAdapter,
    },
    {
      provide: 'CheckoutUseCase',
      useFactory: (
        customerRepository: ICustomerRepository,
        productRepository: IProductRepository,
        couponRepository: ICouponRepository,
        orderRepository: IOrderRepository,
        paymentGateway: IPaymentGateway,
        shippingService: IShippingService,
        antiFraudService: IAntiFraudService,
        emailService: IEmailService,
      ) =>
        new CheckoutUseCase(
          customerRepository,
          productRepository,
          couponRepository,
          orderRepository,
          paymentGateway,
          shippingService,
          antiFraudService,
          emailService,
        ),
      inject: [
        'ICustomerRepository',
        'IProductRepository',
        'ICouponRepository',
        'IOrderRepository',
        'IPaymentGateway',
        'IShippingService',
        'IAntiFraudService',
        'IEmailService',
      ],
    },
    {
      provide: 'CancelOrderUseCase',
      useFactory: (
        orderRepository: IOrderRepository,
        productRepository: IProductRepository,
        paymentGateway: IPaymentGateway,
        emailService: IEmailService,
      ) =>
        new CancelOrderUseCase(
          orderRepository,
          productRepository,
          paymentGateway,
          emailService,
        ),
      inject: [
        'IOrderRepository',
        'IProductRepository',
        'IPaymentGateway',
        'IEmailService',
      ],
    },
  ],
})
export class OrderModule {}
