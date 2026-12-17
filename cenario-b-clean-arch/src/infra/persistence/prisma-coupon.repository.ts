import { Injectable } from '@nestjs/common';
import { Coupon as PrismaCoupon } from '@prisma/client';
import { Coupon, CouponType } from '../../domain/entities/coupon';
import { ICouponRepository } from '../../domain/ports/coupon.repository';
import { PrismaService } from './prisma.service';

function toDomainCoupon(record: PrismaCoupon): Coupon {
  return new Coupon(
    record.id,
    record.code,
    record.type as CouponType,
    record.discount,
    record.expiresAt,
    record.active,
    record.minOrderValue,
    record.vipOnly,
    record.category,
  );
}

@Injectable()
export class PrismaCouponRepository implements ICouponRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByCode(code: string): Promise<Coupon | null> {
    const coupon = await this.prisma.coupon.findUnique({ where: { code } });
    return coupon ? toDomainCoupon(coupon) : null;
  }
}
