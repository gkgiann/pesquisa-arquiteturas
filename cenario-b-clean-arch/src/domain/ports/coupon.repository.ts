import { Coupon } from '../entities/coupon';

export interface ICouponRepository {
  findByCode(code: string): Promise<Coupon | null>;
}
