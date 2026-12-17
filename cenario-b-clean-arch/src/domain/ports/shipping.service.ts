export interface ShippingItem {
  productId: string;
  quantity: number;
}

export interface ShippingQuote {
  cost: number;
  estimatedDays: number;
}

export interface IShippingService {
  quote(zipCode: string, items: ShippingItem[]): Promise<ShippingQuote>;
}
