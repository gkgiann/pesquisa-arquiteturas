export class CustomerNotFoundException extends Error {
  constructor(message = 'Customer not found') {
    super(message);
    this.name = 'CustomerNotFoundException';
  }
}

export class CustomerInactiveException extends Error {
  constructor(message = 'Customer is inactive') {
    super(message);
    this.name = 'CustomerInactiveException';
  }
}

export class ProductNotFoundException extends Error {
  constructor(message = 'Product not found') {
    super(message);
    this.name = 'ProductNotFoundException';
  }
}

export class InsufficientStockException extends Error {
  constructor(message = 'Insufficient stock') {
    super(message);
    this.name = 'InsufficientStockException';
  }
}

export class InvalidCouponException extends Error {
  constructor(message = 'Invalid coupon') {
    super(message);
    this.name = 'InvalidCouponException';
  }
}

export class ShippingQuoteException extends Error {
  constructor(message = 'Failed to quote shipping') {
    super(message);
    this.name = 'ShippingQuoteException';
  }
}

export class FraudDetectedException extends Error {
  constructor(message = 'Fraud detected') {
    super(message);
    this.name = 'FraudDetectedException';
  }
}

export class PaymentRefusedException extends Error {
  constructor(message = 'Payment refused') {
    super(message);
    this.name = 'PaymentRefusedException';
  }
}

export class OrderNotFoundException extends Error {
  constructor(message = 'Order not found') {
    super(message);
    this.name = 'OrderNotFoundException';
  }
}

export class InvalidOrderStatusException extends Error {
  constructor(message = 'Invalid order status') {
    super(message);
    this.name = 'InvalidOrderStatusException';
  }
}

export class RefundFailedException extends Error {
  constructor(message = 'Refund failed') {
    super(message);
    this.name = 'RefundFailedException';
  }
}
