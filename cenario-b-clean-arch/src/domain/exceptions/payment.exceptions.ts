export class ShippingQuoteException extends Error {
  constructor() {
    super('Could not quote shipping');
    this.name = 'ShippingQuoteException';
  }
}

export class FraudDetectedException extends Error {
  constructor() {
    super('Fraud detected');
    this.name = 'FraudDetectedException';
  }
}

export class PaymentRefusedException extends Error {
  constructor() {
    super('Payment refused');
    this.name = 'PaymentRefusedException';
  }
}

export class RefundFailedException extends Error {
  constructor() {
    super('Refund failed');
    this.name = 'RefundFailedException';
  }
}
