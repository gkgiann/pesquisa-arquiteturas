import { HttpService } from '@nestjs/axios';
import { of, throwError } from 'rxjs';
import { PrismaService } from './prisma.service';
import { EmailService } from './email.service';
import { OrderService } from './order.service';
import { CheckoutInputDto } from './dto/checkout-input.dto';
import {
  CustomerInactiveException,
  CustomerNotFoundException,
  FraudDetectedException,
  InsufficientStockException,
  InvalidCouponException,
  InvalidOrderStatusException,
  OrderNotFoundException,
  PaymentRefusedException,
  ProductNotFoundException,
  RefundFailedException,
  ShippingQuoteException,
} from './exceptions/order.exception';

const PAYMENT_URL = 'https://api.gateway.com/process';
const REFUND_URL = 'https://api.gateway.com/refund';
const SHIPPING_URL = 'https://api.shipping.com/quote';
const ANTIFRAUD_URL = 'https://api.antifraud.com/check';

let prismaMock: any;
let httpMock: any;
let emailMock: any;
let service: OrderService;

const futureDate = new Date('2999-01-01T00:00:00.000Z');

function setupHttp(options: {
  shipping?: { cost: number; estimatedDays: number };
  shippingError?: boolean;
  antifraud?: { approved: boolean };
  payment?: { status: string; transactionId: string };
  refund?: { success: boolean; refundId: string };
} = {}): void {
  httpMock.post.mockImplementation((url: string) => {
    if (url === SHIPPING_URL) {
      return options.shippingError
        ? throwError(() => new Error('shipping unavailable'))
        : of({ data: options.shipping ?? { cost: 30, estimatedDays: 5 } });
    }
    if (url === ANTIFRAUD_URL) {
      return of({ data: options.antifraud ?? { approved: true } });
    }
    if (url === PAYMENT_URL) {
      return of({
        data: options.payment ?? { status: 'PAID', transactionId: 'tx-1' },
      });
    }
    if (url === REFUND_URL) {
      return of({
        data: options.refund ?? { success: true, refundId: 'r-1' },
      });
    }
    return throwError(() => new Error(`unexpected url: ${url}`));
  });
}

function checkoutInput(
  overrides: Partial<CheckoutInputDto> = {},
): CheckoutInputDto {
  return {
    customerId: 'c1',
    items: [{ productId: 'p1', quantity: 1 }],
    paymentData: { cardNumber: '4111-1111-1111-1111' },
    ...overrides,
  };
}

beforeEach(() => {
  prismaMock = {
    customer: { findUnique: jest.fn() },
    product: { findUnique: jest.fn(), update: jest.fn() },
    coupon: { findUnique: jest.fn() },
    order: { create: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  };
  httpMock = { post: jest.fn() };
  emailMock = {
    sendOrderConfirmation: jest.fn().mockResolvedValue(undefined),
    sendOrderCancellation: jest.fn().mockResolvedValue(undefined),
  };
  service = new OrderService(
    prismaMock as unknown as PrismaService,
    httpMock as unknown as HttpService,
    emailMock as unknown as EmailService,
  );
});

describe('OrderService.checkout', () => {
  it('deve processar checkout com sucesso para cliente VIP com cupom percentual e frete pago', async () => {
    // Arrange
    const customer = {
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'VIP',
      zipCode: '58000-000',
    };
    const p1 = {
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 10,
      category: 'electronics',
    };
    const p2 = {
      id: 'p2',
      name: 'Produto 2',
      price: 50,
      stock: 10,
      category: 'books',
    };
    const coupon = {
      id: 'coupon-save10',
      code: 'SAVE10',
      type: 'PERCENTAGE',
      discount: 10,
      expiresAt: futureDate,
      active: true,
      minOrderValue: 0,
      vipOnly: false,
      category: null,
    };
    prismaMock.customer.findUnique.mockResolvedValue(customer);
    prismaMock.product.findUnique.mockImplementation(({ where }) =>
      Promise.resolve(where.id === 'p1' ? p1 : p2),
    );
    prismaMock.coupon.findUnique.mockResolvedValue(coupon);
    prismaMock.product.update.mockResolvedValue({});
    prismaMock.order.create.mockResolvedValue({ id: 'o1' });
    setupHttp({ payment: { status: 'PAID', transactionId: 'tx-1' } });

    // Act
    const result = await service.checkout(
      checkoutInput({
        items: [
          { productId: 'p1', quantity: 2 },
          { productId: 'p2', quantity: 1 },
        ],
        couponCode: 'SAVE10',
      }),
    );

    // Assert
    expect(result).toEqual({ orderId: 'o1', status: 'PAID', total: 232.5 });
    expect(prismaMock.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { stock: { decrement: 2 } },
    });
    expect(prismaMock.product.update).toHaveBeenCalledWith({
      where: { id: 'p2' },
      data: { stock: { decrement: 1 } },
    });
    expect(prismaMock.order.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        customerId: 'c1',
        couponId: 'coupon-save10',
        total: 232.5,
        shippingCost: 30,
        status: 'PAID',
        paymentTransactionId: 'tx-1',
        items: {
          create: [
            { productId: 'p1', quantity: 2, price: 100 },
            { productId: 'p2', quantity: 1, price: 50 },
          ],
        },
      }),
    });
    expect(emailMock.sendOrderConfirmation).toHaveBeenCalledWith(
      'a@b.com',
      'o1',
      232.5,
    );
  });

  it('deve processar checkout com sucesso usando cupom FIXED e frete grátis', async () => {
    // Arrange
    const customer = {
      id: 'c2',
      name: 'Cliente 2',
      email: 'c2@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    };
    const p1 = {
      id: 'p1',
      name: 'Produto 1',
      price: 600,
      stock: 5,
      category: 'electronics',
    };
    const coupon = {
      id: 'coupon-fixed50',
      code: 'FIXED50',
      type: 'FIXED',
      discount: 50,
      expiresAt: futureDate,
      active: true,
      minOrderValue: 500,
      vipOnly: false,
      category: null,
    };
    prismaMock.customer.findUnique.mockResolvedValue(customer);
    prismaMock.product.findUnique.mockResolvedValue(p1);
    prismaMock.coupon.findUnique.mockResolvedValue(coupon);
    prismaMock.product.update.mockResolvedValue({});
    prismaMock.order.create.mockResolvedValue({ id: 'o2' });
    setupHttp({ payment: { status: 'PAID', transactionId: 'tx-2' } });

    // Act
    const result = await service.checkout(
      checkoutInput({
        customerId: 'c2',
        items: [{ productId: 'p1', quantity: 1 }],
        couponCode: 'FIXED50',
      }),
    );

    // Assert
    expect(result).toEqual({ orderId: 'o2', status: 'PAID', total: 550 });
    expect(prismaMock.order.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        customerId: 'c2',
        couponId: 'coupon-fixed50',
        total: 550,
        shippingCost: 0,
      }),
    });
    expect(prismaMock.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { stock: { decrement: 1 } },
    });
    expect(emailMock.sendOrderConfirmation).toHaveBeenCalledWith(
      'c2@b.com',
      'o2',
      550,
    );
  });

  it('deve processar checkout com sucesso sem cupom para cliente REGULAR', async () => {
    // Arrange
    const customer = {
      id: 'c3',
      name: 'Cliente 3',
      email: 'c3@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    };
    const p1 = {
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 3,
      category: 'electronics',
    };
    prismaMock.customer.findUnique.mockResolvedValue(customer);
    prismaMock.product.findUnique.mockResolvedValue(p1);
    prismaMock.product.update.mockResolvedValue({});
    prismaMock.order.create.mockResolvedValue({ id: 'o3' });
    setupHttp({ payment: { status: 'PAID', transactionId: 'tx-3' } });

    // Act
    const result = await service.checkout(
      checkoutInput({
        customerId: 'c3',
        items: [{ productId: 'p1', quantity: 1 }],
      }),
    );

    // Assert
    expect(result).toEqual({ orderId: 'o3', status: 'PAID', total: 130 });
    expect(prismaMock.coupon.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { stock: { decrement: 1 } },
    });
    expect(emailMock.sendOrderConfirmation).toHaveBeenCalledWith(
      'c3@b.com',
      'o3',
      130,
    );
  });

  it('deve lançar CustomerNotFoundException quando o cliente não for encontrado', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue(null);

    // Act
    const act = service.checkout(checkoutInput());

    // Assert
    await expect(act).rejects.toThrow(CustomerNotFoundException);
    expect(prismaMock.product.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar CustomerInactiveException quando o cliente estiver inativo', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: false,
      type: 'REGULAR',
      zipCode: '58000-000',
    });

    // Act
    const act = service.checkout(checkoutInput());

    // Assert
    await expect(act).rejects.toThrow(CustomerInactiveException);
    expect(prismaMock.product.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar ProductNotFoundException quando o produto não for encontrado', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue(null);

    // Act
    const act = service.checkout(checkoutInput());

    // Assert
    await expect(act).rejects.toThrow(ProductNotFoundException);
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar InsufficientStockException quando não houver estoque suficiente', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 1,
      category: 'electronics',
    });

    // Act
    const act = service.checkout(
      checkoutInput({ items: [{ productId: 'p1', quantity: 2 }] }),
    );

    // Assert
    await expect(act).rejects.toThrow(InsufficientStockException);
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar InvalidCouponException quando o cupom não for encontrado', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 10,
      category: 'electronics',
    });
    prismaMock.coupon.findUnique.mockResolvedValue(null);

    // Act
    const act = service.checkout(checkoutInput({ couponCode: 'UNKNOWN' }));

    // Assert
    await expect(act).rejects.toThrow(InvalidCouponException);
    expect(httpMock.post).not.toHaveBeenCalled();
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar InvalidCouponException quando o cupom estiver inativo', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 10,
      category: 'electronics',
    });
    prismaMock.coupon.findUnique.mockResolvedValue({
      id: 'coupon-1',
      code: 'INACTIVE',
      type: 'PERCENTAGE',
      discount: 10,
      expiresAt: futureDate,
      active: false,
      minOrderValue: 0,
      vipOnly: false,
      category: null,
    });

    // Act
    const act = service.checkout(checkoutInput({ couponCode: 'INACTIVE' }));

    // Assert
    await expect(act).rejects.toThrow(InvalidCouponException);
    expect(httpMock.post).not.toHaveBeenCalled();
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar InvalidCouponException quando o cupom estiver expirado', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 10,
      category: 'electronics',
    });
    prismaMock.coupon.findUnique.mockResolvedValue({
      id: 'coupon-1',
      code: 'EXPIRED',
      type: 'PERCENTAGE',
      discount: 10,
      expiresAt: new Date('2020-01-01T00:00:00.000Z'),
      active: true,
      minOrderValue: 0,
      vipOnly: false,
      category: null,
    });

    // Act
    const act = service.checkout(checkoutInput({ couponCode: 'EXPIRED' }));

    // Assert
    await expect(act).rejects.toThrow(InvalidCouponException);
    expect(httpMock.post).not.toHaveBeenCalled();
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar InvalidCouponException quando o cupom estiver abaixo do valor mínimo', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 250,
      stock: 10,
      category: 'electronics',
    });
    prismaMock.coupon.findUnique.mockResolvedValue({
      id: 'coupon-1',
      code: 'MIN300',
      type: 'FIXED',
      discount: 10,
      expiresAt: futureDate,
      active: true,
      minOrderValue: 300,
      vipOnly: false,
      category: null,
    });

    // Act
    const act = service.checkout(checkoutInput({ couponCode: 'MIN300' }));

    // Assert
    await expect(act).rejects.toThrow(InvalidCouponException);
    expect(httpMock.post).not.toHaveBeenCalled();
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar InvalidCouponException quando o cupom for VIP-only e o cliente for REGULAR', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 10,
      category: 'electronics',
    });
    prismaMock.coupon.findUnique.mockResolvedValue({
      id: 'coupon-1',
      code: 'VIPONLY',
      type: 'FIXED',
      discount: 10,
      expiresAt: futureDate,
      active: true,
      minOrderValue: 0,
      vipOnly: true,
      category: null,
    });

    // Act
    const act = service.checkout(checkoutInput({ couponCode: 'VIPONLY' }));

    // Assert
    await expect(act).rejects.toThrow(InvalidCouponException);
    expect(httpMock.post).not.toHaveBeenCalled();
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar InvalidCouponException quando a categoria do cupom for incompatível', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 10,
      category: 'electronics',
    });
    prismaMock.coupon.findUnique.mockResolvedValue({
      id: 'coupon-1',
      code: 'BOOKS10',
      type: 'PERCENTAGE',
      discount: 10,
      expiresAt: futureDate,
      active: true,
      minOrderValue: 0,
      vipOnly: false,
      category: 'books',
    });

    // Act
    const act = service.checkout(checkoutInput({ couponCode: 'BOOKS10' }));

    // Assert
    await expect(act).rejects.toThrow(InvalidCouponException);
    expect(httpMock.post).not.toHaveBeenCalled();
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar FraudDetectedException quando o antifraude recusar a compra', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 10,
      category: 'electronics',
    });
    setupHttp({ antifraud: { approved: false } });

    // Act
    const act = service.checkout(checkoutInput());

    // Assert
    await expect(act).rejects.toThrow(FraudDetectedException);
    expect(httpMock.post).toHaveBeenCalledWith(
      ANTIFRAUD_URL,
      expect.objectContaining({ customerId: 'c1', amount: 130 }),
    );
    expect(httpMock.post).not.toHaveBeenCalledWith(
      PAYMENT_URL,
      expect.anything(),
    );
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar PaymentRefusedException quando o pagamento for recusado', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 10,
      category: 'electronics',
    });
    setupHttp({
      payment: { status: 'REFUSED', transactionId: 'tx-refused' },
    });

    // Act
    const act = service.checkout(checkoutInput());

    // Assert
    await expect(act).rejects.toThrow(PaymentRefusedException);
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lançar ShippingQuoteException quando a cotação de frete falhar', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 10,
      category: 'electronics',
    });
    setupHttp({ shippingError: true });

    // Act
    const act = service.checkout(checkoutInput());

    // Assert
    await expect(act).rejects.toThrow(ShippingQuoteException);
    expect(httpMock.post).toHaveBeenCalledWith(
      SHIPPING_URL,
      expect.objectContaining({
        zipCode: '58000-000',
        items: [{ productId: 'p1', quantity: 1 }],
      }),
    );
    expect(httpMock.post).not.toHaveBeenCalledWith(
      ANTIFRAUD_URL,
      expect.anything(),
    );
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.create).not.toHaveBeenCalled();
    expect(emailMock.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve limitar o desconto a zero quando o cupom for maior que o total', async () => {
    // Arrange
    prismaMock.customer.findUnique.mockResolvedValue({
      id: 'c1',
      name: 'Cliente 1',
      email: 'a@b.com',
      active: true,
      type: 'REGULAR',
      zipCode: '58000-000',
    });
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'p1',
      name: 'Produto 1',
      price: 100,
      stock: 10,
      category: 'electronics',
    });
    prismaMock.coupon.findUnique.mockResolvedValue({
      id: 'coupon-1',
      code: 'FIXED1000',
      type: 'FIXED',
      discount: 1000,
      expiresAt: futureDate,
      active: true,
      minOrderValue: 0,
      vipOnly: false,
      category: null,
    });
    prismaMock.product.update.mockResolvedValue({});
    prismaMock.order.create.mockResolvedValue({ id: 'o17' });
    setupHttp({ payment: { status: 'PAID', transactionId: 'tx-17' } });

    // Act
    const result = await service.checkout(
      checkoutInput({ couponCode: 'FIXED1000' }),
    );

    // Assert
    expect(result).toEqual({ orderId: 'o17', status: 'PAID', total: 30 });
    expect(prismaMock.order.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        total: 30,
        shippingCost: 30,
        couponId: 'coupon-1',
      }),
    });
    expect(prismaMock.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { stock: { decrement: 1 } },
    });
    expect(emailMock.sendOrderConfirmation).toHaveBeenCalledWith(
      'a@b.com',
      'o17',
      30,
    );
  });
});

describe('OrderService.cancel', () => {
  it('deve cancelar pedido e reembolsar com sucesso', async () => {
    // Arrange
    const order = {
      id: 'o1',
      customerId: 'c1',
      couponId: null,
      total: 130,
      shippingCost: 0,
      status: 'PAID',
      paymentTransactionId: 'tx-3',
      refundTransactionId: null,
      cancelledAt: null,
      items: [
        {
          id: 'oi1',
          orderId: 'o1',
          productId: 'p1',
          quantity: 1,
          price: 100,
        },
      ],
      customer: {
        id: 'c1',
        name: 'Cliente 1',
        email: 'c1@b.com',
        active: true,
        type: 'REGULAR',
        zipCode: '58000-000',
      },
    };
    prismaMock.order.findUnique.mockResolvedValue(order);
    prismaMock.product.update.mockResolvedValue({});
    prismaMock.order.update.mockResolvedValue({});
    setupHttp({ refund: { success: true, refundId: 'r-1' } });

    // Act
    const result = await service.cancel('o1');

    // Assert
    expect(result).toEqual({ orderId: 'o1', status: 'CANCELLED' });
    expect(prismaMock.order.findUnique).toHaveBeenCalledWith({
      where: { id: 'o1' },
      include: { items: true, customer: true },
    });
    expect(httpMock.post).toHaveBeenCalledWith(REFUND_URL, {
      transactionId: 'tx-3',
      amount: 130,
    });
    expect(prismaMock.product.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { stock: { increment: 1 } },
    });
    expect(prismaMock.order.update).toHaveBeenCalledWith({
      where: { id: 'o1' },
      data: expect.objectContaining({
        status: 'CANCELLED',
        cancelledAt: expect.any(Date),
        refundTransactionId: 'r-1',
      }),
    });
    expect(emailMock.sendOrderCancellation).toHaveBeenCalledWith(
      'c1@b.com',
      'o1',
      130,
    );
  });

  it('deve lançar OrderNotFoundException quando o pedido não for encontrado', async () => {
    // Arrange
    prismaMock.order.findUnique.mockResolvedValue(null);

    // Act
    const act = service.cancel('missing');

    // Assert
    await expect(act).rejects.toThrow(OrderNotFoundException);
    expect(httpMock.post).not.toHaveBeenCalled();
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.update).not.toHaveBeenCalled();
    expect(emailMock.sendOrderCancellation).not.toHaveBeenCalled();
  });

  it('deve lançar InvalidOrderStatusException quando o status do pedido for inválido', async () => {
    // Arrange
    prismaMock.order.findUnique.mockResolvedValue({
      id: 'o1',
      customerId: 'c1',
      couponId: null,
      total: 130,
      shippingCost: 0,
      status: 'PENDING',
      paymentTransactionId: null,
      refundTransactionId: null,
      cancelledAt: null,
      items: [
        {
          id: 'oi1',
          orderId: 'o1',
          productId: 'p1',
          quantity: 1,
          price: 100,
        },
      ],
      customer: {
        id: 'c1',
        name: 'Cliente 1',
        email: 'c1@b.com',
        active: true,
        type: 'REGULAR',
        zipCode: '58000-000',
      },
    });

    // Act
    const act = service.cancel('o1');

    // Assert
    await expect(act).rejects.toThrow(InvalidOrderStatusException);
    expect(httpMock.post).not.toHaveBeenCalled();
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.update).not.toHaveBeenCalled();
    expect(emailMock.sendOrderCancellation).not.toHaveBeenCalled();
  });

  it('deve lançar RefundFailedException sem alterar estado quando o reembolso falhar', async () => {
    // Arrange
    prismaMock.order.findUnique.mockResolvedValue({
      id: 'o1',
      customerId: 'c1',
      couponId: null,
      total: 130,
      shippingCost: 0,
      status: 'PAID',
      paymentTransactionId: 'tx-3',
      refundTransactionId: null,
      cancelledAt: null,
      items: [
        {
          id: 'oi1',
          orderId: 'o1',
          productId: 'p1',
          quantity: 1,
          price: 100,
        },
      ],
      customer: {
        id: 'c1',
        name: 'Cliente 1',
        email: 'c1@b.com',
        active: true,
        type: 'REGULAR',
        zipCode: '58000-000',
      },
    });
    setupHttp({ refund: { success: false, refundId: '' } });

    // Act
    const act = service.cancel('o1');

    // Assert
    await expect(act).rejects.toThrow(RefundFailedException);
    expect(httpMock.post).toHaveBeenCalledWith(REFUND_URL, {
      transactionId: 'tx-3',
      amount: 130,
    });
    expect(prismaMock.product.update).not.toHaveBeenCalled();
    expect(prismaMock.order.update).not.toHaveBeenCalled();
    expect(emailMock.sendOrderCancellation).not.toHaveBeenCalled();
  });
});
