import { Body, Controller, Param, Post } from '@nestjs/common';
import { CheckoutInputDto } from './dto/checkout-input.dto';
import { CheckoutOutputDto } from './dto/checkout-output.dto';
import { CancelOrderOutputDto } from './dto/cancel-order-output.dto';
import { OrderService } from './order.service';

@Controller()
export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  @Post('checkout')
  checkout(@Body() input: CheckoutInputDto): Promise<CheckoutOutputDto> {
    return this.orderService.checkout(input);
  }

  @Post('orders/:id/cancel')
  cancel(@Param('id') id: string): Promise<CancelOrderOutputDto> {
    return this.orderService.cancel(id);
  }
}
