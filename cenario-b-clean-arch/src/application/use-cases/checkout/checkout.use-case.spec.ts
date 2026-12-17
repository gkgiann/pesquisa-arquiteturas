import { Coupon } from '../../../domain/entities/coupon';
import { Customer, CustomerType } from '../../../domain/entities/customer';
import { Product } from '../../../domain/entities/product';
import { InvalidCouponException } from '../../../domain/exceptions/coupon.exceptions';
import {
  CustomerInactiveException,
  CustomerNotFoundException,
} from '../../../domain/exceptions/customer.exceptions';
import {
  FraudDetectedException,
  PaymentRefusedException,
  ShippingQuoteException,
} from '../../../domain/exceptions/payment.exceptions';
import {
  InsufficientStockException,
  ProductNotFoundException,
} from '../../../domain/exceptions/product.exceptions';
import { IAntiFraudService } from '../../../domain/ports/antifraud.service';
import { ICouponRepository } from '../../../domain/ports/coupon.repository';
import { ICustomerRepository } from '../../../domain/ports/customer.repository';
import { IEmailService } from '../../../domain/ports/email.service';
import { IOrderRepository } from '../../../domain/ports/order.repository';
import { IPaymentGateway } from '../../../domain/ports/payment.gateway';
import { IProductRepository } from '../../../domain/ports/product.repository';
import { IShippingService } from '../../../domain/ports/shipping.service';
import { CheckoutInput } from './checkout.input';
import { CheckoutUseCase } from './checkout.use-case';

function createCustomer(
  overrides: Partial<{
    id: string;
    name: string;
    email: string;
    active: boolean;
    type: CustomerType;
    zipCode: string;
  }> = {},
): Customer {
  return new Customer(
    overrides.id ?? 'c1',
    overrides.name ?? 'Cliente',
    overrides.email ?? 'a@b.com',
    overrides.active ?? true,
    overrides.type ?? 'REGULAR',
    overrides.zipCode ?? '58000-000',
  );
}

function createProduct(
  overrides: Partial<{
    id: string;
    name: string;
    price: number;
    stock: number;
    category: string;
  }> = {},
): Product {
  return new Product(
    overrides.id ?? 'p1',
    overrides.name ?? 'Produto',
    overrides.price ?? 100,
    overrides.stock ?? 10,
    overrides.category ?? 'electronics',
  );
}

function createCoupon(
  overrides: Partial<{
    id: string;
    code: string;
    type: 'PERCENTAGE' | 'FIXED';
    discount: number;
    expiresAt: Date;
    active: boolean;
    minOrderValue: number;
    vipOnly: boolean;
    category: string | null;
  }> = {},
): Coupon {
  return new Coupon(
    overrides.id ?? 'coupon-1',
    overrides.code ?? 'SAVE10',
    overrides.type ?? 'PERCENTAGE',
    overrides.discount ?? 10,
    overrides.expiresAt ?? new Date(Date.now() + 86_400_000),
    overrides.active ?? true,
    overrides.minOrderValue ?? 0,
    overrides.vipOnly ?? false,
    overrides.category ?? null,
  );
}

function createInput(
  customerId: string,
  items: Array<{ productId: string; quantity: number }>,
  couponCode?: string,
): CheckoutInput {
  return {
    customerId,
    items,
    couponCode,
    paymentData: { cardNumber: '4111111111111111' },
  };
}

describe('CheckoutUseCase', () => {
  let customerRepository: jest.Mocked<ICustomerRepository>;
  let productRepository: jest.Mocked<IProductRepository>;
  let couponRepository: jest.Mocked<ICouponRepository>;
  let orderRepository: jest.Mocked<IOrderRepository>;
  let paymentGateway: jest.Mocked<IPaymentGateway>;
  let shippingService: jest.Mocked<IShippingService>;
  let antiFraudService: jest.Mocked<IAntiFraudService>;
  let emailService: jest.Mocked<IEmailService>;
  let useCase: CheckoutUseCase;

  beforeEach(() => {
    customerRepository = {
      findById: jest.fn(),
    };
    productRepository = {
      findById: jest.fn(),
      updateStock: jest.fn(),
    };
    couponRepository = {
      findByCode: jest.fn(),
    };
    orderRepository = {
      save: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
    };
    paymentGateway = {
      processPayment: jest.fn(),
      refund: jest.fn(),
    };
    shippingService = {
      quote: jest.fn(),
    };
    antiFraudService = {
      check: jest.fn(),
    };
    emailService = {
      sendOrderConfirmation: jest.fn(),
      sendOrderCancellation: jest.fn(),
    };

    useCase = new CheckoutUseCase(
      customerRepository,
      productRepository,
      couponRepository,
      orderRepository,
      paymentGateway,
      shippingService,
      antiFraudService,
      emailService,
    );
  });

  function arrangeBase(customer: Customer, products: Product[]): void {
    customerRepository.findById.mockResolvedValue(customer);
    productRepository.findById.mockImplementation(async (id) =>
      products.find((product) => product.id === id) ?? null,
    );
    shippingService.quote.mockResolvedValue({ cost: 30, estimatedDays: 5 });
    antiFraudService.check.mockResolvedValue({ approved: true });
    paymentGateway.processPayment.mockResolvedValue({
      status: 'PAID',
      transactionId: 'tx-1',
    });
    orderRepository.save.mockImplementation(async (order) =>
      order.withId('o1'),
    );
  }

  it('deve concluir checkout de cliente VIP com cupom percentual e frete pago', async () => {
    // Arrange
    const customer = createCustomer({ type: 'VIP' });
    const p1 = createProduct({ id: 'p1', price: 100, stock: 10 });
    const p2 = createProduct({
      id: 'p2',
      price: 50,
      stock: 10,
      category: 'books',
    });
    const coupon = createCoupon({
      id: 'coupon-save10',
      code: 'SAVE10',
      type: 'PERCENTAGE',
      discount: 10,
    });
    arrangeBase(customer, [p1, p2]);
    couponRepository.findByCode.mockResolvedValue(coupon);

    // Act
    const result = await useCase.execute(
      createInput('c1', [
        { productId: 'p1', quantity: 2 },
        { productId: 'p2', quantity: 1 },
      ], 'SAVE10'),
    );

    // Assert
    expect(result).toEqual({ orderId: 'o1', status: 'PAID', total: 232.5 });
    expect(productRepository.updateStock).toHaveBeenCalledWith('p1', 8);
    expect(productRepository.updateStock).toHaveBeenCalledWith('p2', 9);
    expect(orderRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        couponId: 'coupon-save10',
        total: 232.5,
        shippingCost: 30,
        status: 'PAID',
        paymentTransactionId: 'tx-1',
      }),
    );
    expect(emailService.sendOrderConfirmation).toHaveBeenCalledWith(
      'a@b.com',
      'o1',
      232.5,
    );
  });

  it('deve concluir checkout com cupom fixo e frete gratis', async () => {
    // Arrange
    const customer = createCustomer({ id: 'c2', type: 'REGULAR' });
    const p1 = createProduct({ id: 'p1', price: 600, stock: 5 });
    const coupon = createCoupon({
      id: 'coupon-fixed50',
      code: 'FIXED50',
      type: 'FIXED',
      discount: 50,
      minOrderValue: 500,
    });
    arrangeBase(customer, [p1]);
    couponRepository.findByCode.mockResolvedValue(coupon);
    paymentGateway.processPayment.mockResolvedValue({
      status: 'PAID',
      transactionId: 'tx-2',
    });

    // Act
    const result = await useCase.execute(
      createInput('c2', [{ productId: 'p1', quantity: 1 }], 'FIXED50'),
    );

    // Assert
    expect(result).toEqual({ orderId: 'o1', status: 'PAID', total: 550 });
    expect(productRepository.updateStock).toHaveBeenCalledWith('p1', 4);
    expect(orderRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ total: 550, shippingCost: 0 }),
    );
    expect(emailService.sendOrderConfirmation).toHaveBeenCalledWith(
      'a@b.com',
      'o1',
      550,
    );
  });

  it('deve concluir checkout sem cupom para cliente regular', async () => {
    // Arrange
    const customer = createCustomer({ id: 'c3', type: 'REGULAR' });
    const p1 = createProduct({ id: 'p1', price: 100, stock: 3 });
    arrangeBase(customer, [p1]);
    paymentGateway.processPayment.mockResolvedValue({
      status: 'PAID',
      transactionId: 'tx-3',
    });

    // Act
    const result = await useCase.execute(
      createInput('c3', [{ productId: 'p1', quantity: 1 }]),
    );

    // Assert
    expect(result).toEqual({ orderId: 'o1', status: 'PAID', total: 130 });
    expect(couponRepository.findByCode).not.toHaveBeenCalled();
    expect(productRepository.updateStock).toHaveBeenCalledWith('p1', 2);
    expect(emailService.sendOrderConfirmation).toHaveBeenCalledWith(
      'a@b.com',
      'o1',
      130,
    );
  });

  it('deve lancar CustomerNotFoundException quando o cliente nao existe', async () => {
    // Arrange
    customerRepository.findById.mockResolvedValue(null);

    // Act
    const action = useCase.execute(
      createInput('inexistente', [{ productId: 'p1', quantity: 1 }]),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(CustomerNotFoundException);
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve lancar CustomerInactiveException quando o cliente esta inativo', async () => {
    // Arrange
    customerRepository.findById.mockResolvedValue(
      createCustomer({ active: false }),
    );

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 1 }]),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(CustomerInactiveException);
    expect(productRepository.findById).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve lancar ProductNotFoundException quando o produto nao existe', async () => {
    // Arrange
    customerRepository.findById.mockResolvedValue(createCustomer());
    productRepository.findById.mockResolvedValue(null);

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'inexistente', quantity: 1 }]),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(ProductNotFoundException);
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve lancar InsufficientStockException quando o estoque e insuficiente', async () => {
    // Arrange
    customerRepository.findById.mockResolvedValue(createCustomer());
    productRepository.findById.mockResolvedValue(
      createProduct({ stock: 1 }),
    );

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 2 }]),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(InsufficientStockException);
    expect(productRepository.updateStock).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve lancar InvalidCouponException quando o cupom nao existe', async () => {
    // Arrange
    const p1 = createProduct({ price: 100, stock: 10 });
    arrangeBase(createCustomer(), [p1]);
    couponRepository.findByCode.mockResolvedValue(null);

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 1 }], 'NAOEXISTE'),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(InvalidCouponException);
    expect(shippingService.quote).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve lancar InvalidCouponException quando o cupom esta inativo', async () => {
    // Arrange
    const p1 = createProduct({ price: 100, stock: 10 });
    arrangeBase(createCustomer(), [p1]);
    couponRepository.findByCode.mockResolvedValue(
      createCoupon({ active: false }),
    );

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 1 }], 'SAVE10'),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(InvalidCouponException);
    expect(shippingService.quote).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve lancar InvalidCouponException quando o cupom esta expirado', async () => {
    // Arrange
    const p1 = createProduct({ price: 100, stock: 10 });
    arrangeBase(createCustomer(), [p1]);
    couponRepository.findByCode.mockResolvedValue(
      createCoupon({ expiresAt: new Date(Date.now() - 86_400_000) }),
    );

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 1 }], 'SAVE10'),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(InvalidCouponException);
    expect(shippingService.quote).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve lancar InvalidCouponException quando o valor minimo nao e atingido', async () => {
    // Arrange
    const p1 = createProduct({ id: 'p1', price: 100, stock: 10 });
    const p2 = createProduct({
      id: 'p2',
      price: 50,
      stock: 10,
      category: 'books',
    });
    arrangeBase(createCustomer({ type: 'REGULAR' }), [p1, p2]);
    couponRepository.findByCode.mockResolvedValue(
      createCoupon({ minOrderValue: 300 }),
    );

    // Act
    const action = useCase.execute(
      createInput(
        'c1',
        [
          { productId: 'p1', quantity: 2 },
          { productId: 'p2', quantity: 1 },
        ],
        'SAVE10',
      ),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(InvalidCouponException);
    expect(shippingService.quote).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve lancar InvalidCouponException quando o cupom e exclusivo VIP', async () => {
    // Arrange
    const p1 = createProduct({ price: 100, stock: 10 });
    arrangeBase(createCustomer({ type: 'REGULAR' }), [p1]);
    couponRepository.findByCode.mockResolvedValue(
      createCoupon({ vipOnly: true }),
    );

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 1 }], 'SAVE10'),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(InvalidCouponException);
    expect(shippingService.quote).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve lancar InvalidCouponException quando a categoria do cupom e incompativel', async () => {
    // Arrange
    const p1 = createProduct({
      price: 100,
      stock: 10,
      category: 'electronics',
    });
    arrangeBase(createCustomer(), [p1]);
    couponRepository.findByCode.mockResolvedValue(
      createCoupon({ category: 'books' }),
    );

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 1 }], 'SAVE10'),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(InvalidCouponException);
    expect(shippingService.quote).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve lancar FraudDetectedException quando o antifraude recusa', async () => {
    // Arrange
    const p1 = createProduct({ price: 100, stock: 10 });
    arrangeBase(createCustomer(), [p1]);
    antiFraudService.check.mockResolvedValue({ approved: false });

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 1 }]),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(FraudDetectedException);
    expect(paymentGateway.processPayment).not.toHaveBeenCalled();
    expect(productRepository.updateStock).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
    expect(emailService.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lancar PaymentRefusedException quando o pagamento e recusado', async () => {
    // Arrange
    const p1 = createProduct({ price: 100, stock: 10 });
    arrangeBase(createCustomer(), [p1]);
    paymentGateway.processPayment.mockResolvedValue({
      status: 'REFUSED',
      transactionId: 'tx-refused',
    });

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 1 }]),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(PaymentRefusedException);
    expect(productRepository.updateStock).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
    expect(emailService.sendOrderConfirmation).not.toHaveBeenCalled();
  });

  it('deve lancar ShippingQuoteException quando a cotacao de frete falha', async () => {
    // Arrange
    const p1 = createProduct({ price: 100, stock: 10 });
    arrangeBase(createCustomer(), [p1]);
    shippingService.quote.mockRejectedValue(new Error('shipping down'));

    // Act
    const action = useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 1 }]),
    );

    // Assert
    await expect(action).rejects.toBeInstanceOf(ShippingQuoteException);
    expect(antiFraudService.check).not.toHaveBeenCalled();
    expect(paymentGateway.processPayment).not.toHaveBeenCalled();
    expect(productRepository.updateStock).not.toHaveBeenCalled();
    expect(orderRepository.save).not.toHaveBeenCalled();
  });

  it('deve limitar o desconto a zero quando ele supera o total', async () => {
    // Arrange
    const p1 = createProduct({ price: 100, stock: 5 });
    const coupon = createCoupon({
      id: 'coupon-fixed1000',
      code: 'FIXED1000',
      type: 'FIXED',
      discount: 1000,
    });
    arrangeBase(createCustomer({ type: 'REGULAR' }), [p1]);
    couponRepository.findByCode.mockResolvedValue(coupon);

    // Act
    const result = await useCase.execute(
      createInput('c1', [{ productId: 'p1', quantity: 1 }], 'FIXED1000'),
    );

    // Assert
    expect(result).toEqual({ orderId: 'o1', status: 'PAID', total: 30 });
    expect(productRepository.updateStock).toHaveBeenCalledWith('p1', 4);
    expect(orderRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ total: 30, shippingCost: 30 }),
    );
    expect(emailService.sendOrderConfirmation).toHaveBeenCalledWith(
      'a@b.com',
      'o1',
      30,
    );
  });
});
