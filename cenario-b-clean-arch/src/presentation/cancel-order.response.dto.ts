export class CancelOrderResponseDto {
  constructor(
    public readonly orderId: string,
    public readonly status: 'CANCELLED',
  ) {}
}
