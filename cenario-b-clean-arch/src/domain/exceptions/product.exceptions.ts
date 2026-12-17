export class ProductNotFoundException extends Error {
  constructor() {
    super('Product not found');
    this.name = 'ProductNotFoundException';
  }
}

export class InsufficientStockException extends Error {
  constructor() {
    super('Insufficient stock');
    this.name = 'InsufficientStockException';
  }
}
