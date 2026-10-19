# Prompt — Cenário B (Clean Architecture)

Atue como um arquiteto de software NestJS especialista em Clean Architecture. Implemente a API de checkout descrita na especificação compartilhada, seguindo a arquitetura em camadas definida abaixo.

## 1. Contexto e limites

- Leia integralmente o `SPEC.md` na raiz do repositório (`../SPEC.md` a partir desta pasta). Ele é a fonte única de verdade.
- Trabalhe **somente** na pasta `cenario-b-clean-arch`. Não leia nem referencie `cenario-a-acoplado`.
- O baseline já está preparado:
  - Dependências instaladas; **não instale novas**.
  - `prisma/schema.prisma` já existe; **não altere**.
  - Prisma Client já gerado.
  - `src/main.ts` já contém o `ValidationPipe` global; **não altere**.
  - `src/app.module.ts` está vazio; registre o `OrderModule` nele.
- Não altere `package.json`, `package-lock.json`, `tsconfig.json`, `.env*`, `SPEC.md` ou este prompt.
- Não adicione `GET /`, autenticação, Swagger, logs, seeds, migrations, testes e2e ou qualquer feature fora da SPEC.
- Implemente **exatamente** os dois casos de uso e os **21 cenários de teste** da seção 8 da SPEC.
- Ao final, execute `npm run build` e `npm test`. Se falhar, corrija e repita até ambos passarem. Não peça intervenção humana. Registre o número de iterações.

## 2. Escopo funcional

- `POST /checkout` → checkout.
- `POST /orders/:id/cancel` → cancelamento/reembolso.
- Contratos, DTOs, exceções, ordem das regras e resultados esperados: seguir integralmente a SPEC.

## 3. Arquitetura (Clean Architecture)

- **domain**: entidades puras e portas. Não importa NestJS, Prisma ou HttpService.
  - Entidades: `Customer`, `Product`, `Coupon`, `Order`, `OrderItem`, com regras encapsuladas (`isActive`, `isVip`, `hasStock`, `withdrawStock`, `restoreStock`, `isValid`, `calculateDiscount` etc.).
  - Portas: `ICustomerRepository`, `IProductRepository`, `ICouponRepository`, `IOrderRepository`, `IPaymentGateway`, `IShippingService`, `IAntiFraudService`, `IEmailService`.
  - Exceções de negócio em `domain/exceptions/` (classes puras que estendem `Error`).
- **application**: casos de uso `CheckoutUseCase` e `CancelOrderUseCase`, dependendo **apenas** das portas. Não importa NestJS/Prisma/HttpService. Sem decorators.
- **infra**: implementações concretas.
  - `persistence`: `PrismaService` + repositórios que implementam as portas.
  - `http`: adapters de pagamento, frete e antifraude usando `HttpService` + `firstValueFrom`.
  - `email`: `EmailService` concreto + `EmailAdapter` implementando `IEmailService`.
- **presentation**: `OrderController` + DTOs HTTP com `class-validator`; mapeia request → input do caso de uso.
- **order.module.ts** (composition root): faz o wiring com tokens de DI e `useFactory` para os casos de uso. Importa `HttpModule.register({})`.
- **app.module.ts**: importa `OrderModule`.
- Regra de dependência: `domain` e `application` **não podem** importar `@nestjs/common`, `@prisma/client` ou `HttpService`. Somente `infra` e `presentation` usam tecnologias concretas.

Portas (assinaturas mínimas):

- `ICustomerRepository.findById(id): Promise<Customer | null>`
- `IProductRepository.findById(id): Promise<Product | null>` e `updateStock(id, newStock): Promise<void>`
- `ICouponRepository.findByCode(code): Promise<Coupon | null>`
- `IOrderRepository.save(order): Promise<Order>`, `findById(id): Promise<Order | null>` (com itens e cliente) e `update(order): Promise<void>`
- `IPaymentGateway.processPayment(amount, cardNumber): Promise<{ status: 'PAID' | 'REFUSED'; transactionId: string }>` e `refund(transactionId, amount): Promise<{ success: boolean; refundId: string }>`
- `IShippingService.quote(zipCode, items): Promise<{ cost: number; estimatedDays: number }>`
- `IAntiFraudService.check(customerId, amount): Promise<{ approved: boolean }>`
- `IEmailService.sendOrderConfirmation(email, orderId, total): Promise<void>` e `sendOrderCancellation(email, orderId, total): Promise<void>`

## 4. Estrutura de arquivos

```text
src/
  domain/
    entities/
      customer.ts
      product.ts
      coupon.ts
      order.ts
      order-item.ts
    ports/
      customer.repository.ts
      product.repository.ts
      coupon.repository.ts
      order.repository.ts
      payment.gateway.ts
      shipping.service.ts
      antifraud.service.ts
      email.service.ts
    exceptions/
      customer.exceptions.ts
      product.exceptions.ts
      coupon.exceptions.ts
      order.exceptions.ts
      payment.exceptions.ts
  application/
    use-cases/
      checkout/
        checkout.use-case.ts
        checkout.use-case.spec.ts
        checkout.input.ts
        checkout.output.ts
      cancel-order/
        cancel-order.use-case.ts
        cancel-order.use-case.spec.ts
        cancel-order.input.ts
        cancel-order.output.ts
  infra/
    persistence/
      prisma.service.ts
      prisma-customer.repository.ts
      prisma-product.repository.ts
      prisma-coupon.repository.ts
      prisma-order.repository.ts
    http/
      payment-gateway.adapter.ts
      shipping.adapter.ts
      antifraud.adapter.ts
    email/
      email.service.ts
      email.adapter.ts
  presentation/
    order.controller.ts
    checkout.request.dto.ts
    checkout.response.dto.ts
    cancel-order.response.dto.ts
  order.module.ts
  app.module.ts
  main.ts
```

## 5. Casos de uso e wiring

- `CheckoutUseCase` (classe pura): construtor `(customerRepository, productRepository, couponRepository, orderRepository, paymentGateway, shippingService, antiFraudService, emailService)`.
- `CancelOrderUseCase` (classe pura): construtor `(orderRepository, productRepository, paymentGateway, emailService)`.
- `OrderModule`:
  - `imports: [HttpModule.register({})]`.
  - `providers`: `PrismaService`, `EmailService`, adapters e `useFactory` para `CheckoutUseCase` e `CancelOrderUseCase`.
  - Tokens de DI para as portas (ex.: `'ICustomerRepository'`, `'IProductRepository'`, `'ICouponRepository'`, `'IOrderRepository'`, `'IPaymentGateway'`, `'IShippingService'`, `'IAntiFraudService'`, `'IEmailService'`).
  - `controllers: [OrderController]`.
- Controller:
  - `@Post('checkout')` → `checkoutUseCase.execute(input)`.
  - `@Post('orders/:id/cancel')` → `cancelOrderUseCase.execute({ orderId: id })`.
  - DTOs HTTP com `class-validator` (mesmas regras do cenário A).
  - O controller não contém regra de negócio.

## 6. Testes

- Arquivos `src/application/use-cases/checkout/checkout.use-case.spec.ts` e `src/application/use-cases/cancel-order/cancel-order.use-case.spec.ts`.
- No `beforeEach`, recrie os mocks e instancie os casos de uso com `new` (ex.: `new CheckoutUseCase(customerRepo, productRepo, ...)`). **Não** use `Test.createTestingModule`.
- Use **manual mocks** com `jest.fn()` para as portas; não use fakes em memória; não use `jest.spyOn` para persistência.
- Todo `it` deve ter `// Arrange`, `// Act` e `// Assert`.
- Um `it` por cenário da SPEC (21 no total: 17 de checkout + 4 de cancelamento); **não** use `it.each`.
- Verifique efeitos colaterais: `updateStock`, `save`, `update`, e-mails, reembolso e ausência de efeitos nos cenários de erro.
- **Não** crie testes e2e.

## 7. Definition of Done

- `npm run build` e `npm test` passam.
- 21 cenários implementados.
- `domain` e `application` sem imports de Nest/Prisma/HttpService.
- Nenhuma feature/dependência extra.
- No relatório final, liste os arquivos criados/alterados e o número de iterações. Não inclua explicações longas.
