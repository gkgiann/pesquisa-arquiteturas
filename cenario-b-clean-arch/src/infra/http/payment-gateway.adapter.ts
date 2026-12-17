import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { firstValueFrom } from 'rxjs';
import {
  IPaymentGateway,
  PaymentResult,
  RefundResult,
} from '../../domain/ports/payment.gateway';

const PAYMENT_URL = 'https://api.gateway.com/process';
const REFUND_URL = 'https://api.gateway.com/refund';

@Injectable()
export class PaymentGatewayAdapter implements IPaymentGateway {
  constructor(private readonly httpService: HttpService) {}

  async processPayment(
    amount: number,
    cardNumber: string,
  ): Promise<PaymentResult> {
    const response = await firstValueFrom(
      this.httpService.post<PaymentResult>(PAYMENT_URL, {
        amount,
        cardNumber,
      }),
    );
    return response.data;
  }

  async refund(
    transactionId: string,
    amount: number,
  ): Promise<RefundResult> {
    const response = await firstValueFrom(
      this.httpService.post<RefundResult>(REFUND_URL, {
        transactionId,
        amount,
      }),
    );
    return response.data;
  }
}
