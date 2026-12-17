export class InvalidCouponException extends Error {
  constructor() {
    super('Invalid coupon');
    this.name = 'InvalidCouponException';
  }
}
