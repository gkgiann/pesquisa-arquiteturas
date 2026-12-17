export class OrderNotFoundException extends Error {
  constructor() {
    super('Order not found');
    this.name = 'OrderNotFoundException';
  }
}

export class InvalidOrderStatusException extends Error {
  constructor() {
    super('Invalid order status');
    this.name = 'InvalidOrderStatusException';
  }
}
