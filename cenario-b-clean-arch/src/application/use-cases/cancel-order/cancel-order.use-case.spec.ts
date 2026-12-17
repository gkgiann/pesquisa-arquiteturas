import { Customer } from '../../../domain/entities/customer';
import { OrderItem } from '../../../domain/entities/order-item';
import { Order, OrderStatus } from '../../../domain/entities/order';
import { Product } from '../../../domain/entities/product';
import {
  InvalidOrderStatusException,
  OrderNotFoundException,
} from '../../../domain/exceptions/order.exceptions';
import { RefundFailedException } from '../../../domain/exceptions/payment.exceptions';
import { IEmailService } from '../../../domain/ports/email.service';
import { IOrderRepository } from '../../../domain/ports/order.repository';
import { IPaymentGateway } from '../../../domain/ports/payment.gateway';
import { IProductRepository } from '../../../domain/ports/product.repository';
import { CancelOrderUseCase } from './cancel-order.use-case';

const customer = new Customer(
  'c1',
  'Cliente',
  'a@b.com',
  true,
  'REGULAR',
  '58000-000',
);

function createOrder(
  overrides: Partial<{
    id: string;
    status: OrderStatus;
    total: number;
    paymentTransactionId: string | null;
  }> = {},
): Order {
  return new Order(
    overrides.id ?? 'o1',
    'c1',
    null,
    overrides.total ?? 130,
    0,
    overrides.status ?? 'PAID',
    overrides.paymentTransactionId ?? 'tx-3',
    null,
    null,
    customer,
    [new OrderItem('p1', 1, 100)],
  );
}

describe('CancelOrderUseCase', () => {
  let orderRepository: jest.Mocked<IOrderRepository>;
  let productRepository: jest.Mocked<IProductRepository>;
  let paymentGateway: jest.Mocked<IPaymentGateway>;
  let emailService: jest.Mocked<IEmailService>;
  let useCase: CancelOrderUseCase;

  beforeEach(() => {
    orderRepository = {
      save: jest.fn(),
      findById: jest.fn(),
      update: jest.fn(),
    };
    productRepository = {
      findById: jest.fn(),
      updateStock: jest.fn(),
    };
    paymentGateway = {
      processPayment: jest.fn(),
      refund: jest.fn(),
    };
    emailService = {
      sendOrderConfirmation: jest.fn(),
      sendOrderCancellation: jest.fn(),
    };

    useCase = new CancelOrderUseCase(
      orderRepository,
      productRepository,
      paymentGateway,
      emailService,
    );
  });

  it('deve cancelar o pedido e reembolsar o valor', async () => {
    // Arrange
    const order = createOrder();
    orderRepository.findById.mockResolvedValue(order);
    productRepository.findById.mockResolvedValue(
      new Product('p1', 'Produto', 100, 2, 'electronics'),
    );
    paymentGateway.refund.mockResolvedValue({
      success: true,
      refundId: 'r-1',
    });

    // Act
    const result = await useCase.execute({ orderId: 'o1' });

    // Assert
    expect(result).toEqual({ orderId: 'o1', status: 'CANCELLED' });
    expect(paymentGateway.refund).toHaveBeenCalledWith('tx-3', 130);
    expect(productRepository.updateStock).toHaveBeenCalledWith('p1', 3);
    expect(orderRepository.update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'o1',
        status: 'CANCELLED',
        refundTransactionId: 'r-1',
        cancelledAt: expect.any(Date),
      }),
    );
    expect(emailService.sendOrderCancellation).toHaveBeenCalledWith(
      'a@b.com',
      'o1',
      130,
    );
  });

  it('deve lancar OrderNotFoundException quando o pedido nao existe', async () => {
    // Arrange
    orderRepository.findById.mockResolvedValue(null);

    // Act
    const action = useCase.execute({ orderId: 'inexistente' });

    // Assert
    await expect(action).rejects.toBeInstanceOf(OrderNotFoundException);
    expect(paymentGateway.refund).not.toHaveBeenCalled();
    expect(productRepository.updateStock).not.toHaveBeenCalled();
    expect(orderRepository.update).not.toHaveBeenCalled();
    expect(emailService.sendOrderCancellation).not.toHaveBeenCalled();
  });

  it('deve lancar InvalidOrderStatusException quando o pedido nao esta pago', async () => {
    // Arrange
    orderRepository.findById.mockResolvedValue(
      createOrder({ status: 'PENDING' }),
    );

    // Act
    const action = useCase.execute({ orderId: 'o1' });

    // Assert
    await expect(action).rejects.toBeInstanceOf(
      InvalidOrderStatusException,
    );
    expect(paymentGateway.refund).not.toHaveBeenCalled();
    expect(productRepository.updateStock).not.toHaveBeenCalled();
    expect(orderRepository.update).not.toHaveBeenCalled();
    expect(emailService.sendOrderCancellation).not.toHaveBeenCalled();
  });

  it('deve lancar RefundFailedException quando o reembolso falha', async () => {
    // Arrange
    orderRepository.findById.mockResolvedValue(createOrder());
    paymentGateway.refund.mockResolvedValue({
      success: false,
      refundId: '',
    });

    // Act
    const action = useCase.execute({ orderId: 'o1' });

    // Assert
    await expect(action).rejects.toBeInstanceOf(RefundFailedException);
    expect(productRepository.updateStock).not.toHaveBeenCalled();
    expect(orderRepository.update).not.toHaveBeenCalled();
    expect(emailService.sendOrderCancellation).not.toHaveBeenCalled();
  });
});
