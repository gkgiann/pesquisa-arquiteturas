import { Injectable } from '@nestjs/common';

@Injectable()
export class EmailService {
  async sendOrderConfirmation(
    email: string,
    orderId: string,
    total: number,
  ): Promise<void> {
    void email;
    void orderId;
    void total;
  }

  async sendOrderCancellation(
    email: string,
    orderId: string,
    total: number,
  ): Promise<void> {
    void email;
    void orderId;
    void total;
  }
}
