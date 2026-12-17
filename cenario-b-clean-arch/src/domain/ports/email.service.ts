export interface IEmailService {
  sendOrderConfirmation(
    email: string,
    orderId: string,
    total: number,
  ): Promise<void>;
  sendOrderCancellation(
    email: string,
    orderId: string,
    total: number,
  ): Promise<void>;
}
