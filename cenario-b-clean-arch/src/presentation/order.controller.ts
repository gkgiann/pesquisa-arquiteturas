import { Body, Controller, Inject, Param, Post } from '@nestjs/common';
import { CancelOrderUseCase } from '../application/use-cases/cancel-order/cancel-order.use-case';
import { CheckoutUseCase } from '../application/use-cases/checkout/checkout.use-case';
import { CancelOrderResponseDto } from './cancel-order.response.dto';
import { CheckoutRequestDto } from './checkout.request.dto';
import { CheckoutResponseDto } from './checkout.response.dto';

@Controller()
export class OrderController {
  constructor(
    @Inject('CheckoutUseCase')
    private readonly checkoutUseCase: CheckoutUseCase,
    @Inject('CancelOrderUseCase')
    private readonly cancelOrderUseCase: CancelOrderUseCase,
  ) {}

  @Post('checkout')
  async checkout(
    @Body() request: CheckoutRequestDto,
  ): Promise<CheckoutResponseDto> {
    const output = await this.checkoutUseCase.execute({
      customerId: request.customerId,
      items: request.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      })),
      couponCode: request.couponCode,
      paymentData: {
        cardNumber: request.paymentData.cardNumber,
      },
    });
    return new CheckoutResponseDto(
      output.orderId,
      output.status,
      output.total,
    );
  }

  @Post('orders/:id/cancel')
  async cancel(
    @Param('id') id: string,
  ): Promise<CancelOrderResponseDto> {
    const output = await this.cancelOrderUseCase.execute({ orderId: id });
    return new CancelOrderResponseDto(output.orderId, output.status);
  }
}
