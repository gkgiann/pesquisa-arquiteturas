export class Product {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly price: number,
    public readonly stock: number,
    public readonly category: string,
  ) {}

  hasStock(quantity: number): boolean {
    return this.stock >= quantity;
  }

  withdrawStock(quantity: number): Product {
    return new Product(
      this.id,
      this.name,
      this.price,
      this.stock - quantity,
      this.category,
    );
  }

  restoreStock(quantity: number): Product {
    return new Product(
      this.id,
      this.name,
      this.price,
      this.stock + quantity,
      this.category,
    );
  }
}
