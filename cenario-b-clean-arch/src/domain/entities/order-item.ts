export class OrderItem {
  constructor(
    public readonly productId: string,
    public readonly quantity: number,
    public readonly price: number,
    public readonly id?: string,
    public readonly orderId?: string,
  ) {}
}
