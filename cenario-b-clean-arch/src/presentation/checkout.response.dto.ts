export class CheckoutResponseDto {
  constructor(
    public readonly orderId: string,
    public readonly status: 'PAID',
    public readonly total: number,
  ) {}
}
