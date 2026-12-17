export interface PaymentResult {
  status: 'PAID' | 'REFUSED';
  transactionId: string;
}

export interface RefundResult {
  success: boolean;
  refundId: string;
}

export interface IPaymentGateway {
  processPayment(amount: number, cardNumber: string): Promise<PaymentResult>;
  refund(transactionId: string, amount: number): Promise<RefundResult>;
}
