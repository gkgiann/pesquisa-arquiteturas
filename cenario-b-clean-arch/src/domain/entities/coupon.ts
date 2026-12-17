export type CouponType = 'PERCENTAGE' | 'FIXED';

export class Coupon {
  constructor(
    public readonly id: string,
    public readonly code: string,
    public readonly type: CouponType,
    public readonly discount: number,
    public readonly expiresAt: Date,
    public readonly active: boolean,
    public readonly minOrderValue: number,
    public readonly vipOnly: boolean,
    public readonly category: string | null,
  ) {}

  isValid(now: Date = new Date()): boolean {
    return this.active && this.expiresAt.getTime() >= now.getTime();
  }

  calculateDiscount(subtotal: number): number {
    if (this.type === 'PERCENTAGE') {
      return subtotal * (this.discount / 100);
    }
    return this.discount;
  }
}
