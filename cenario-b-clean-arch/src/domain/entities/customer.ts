export type CustomerType = 'REGULAR' | 'VIP';

export class Customer {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly email: string,
    public readonly active: boolean,
    public readonly type: CustomerType,
    public readonly zipCode: string,
  ) {}

  isActive(): boolean {
    return this.active;
  }

  isVip(): boolean {
    return this.type === 'VIP';
  }
}
