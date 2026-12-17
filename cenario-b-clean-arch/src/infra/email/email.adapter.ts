import { Injectable } from '@nestjs/common';
import { IEmailService } from '../../domain/ports/email.service';
import { EmailService } from './email.service';

@Injectable()
export class EmailAdapter implements IEmailService {
  constructor(private readonly emailService: EmailService) {}

  async sendOrderConfirmation(
    email: string,
    orderId: string,
    total: number,
  ): Promise<void> {
    await this.emailService.sendOrderConfirmation(email, orderId, total);
  }

  async sendOrderCancellation(
    email: string,
    orderId: string,
    total: number,
  ): Promise<void> {
    await this.emailService.sendOrderCancellation(email, orderId, total);
  }
}
