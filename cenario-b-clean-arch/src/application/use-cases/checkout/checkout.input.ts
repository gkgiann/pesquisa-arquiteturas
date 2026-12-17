export interface CheckoutItemInput {
  productId: string;
  quantity: number;
}

export interface CheckoutInput {
  customerId: string;
  items: CheckoutItemInput[];
  couponCode?: string;
  paymentData: {
    cardNumber: string;
  };
}
