# Especificação funcional — API de checkout (e-commerce)

Esta especificação é **agnóstica de arquitetura** e deve ser seguida integralmente pelos dois cenários experimentais (A — acoplado; B — Clean Architecture). Comportamento, contratos, dados e resultados esperados devem ser idênticos nos dois.

## 1. Escopo

### Casos de uso
1. **Checkout de pedido** — `POST /checkout`
2. **Cancelamento/reembolso de pedido** — `POST /orders/:id/cancel`

### Fora de escopo
- Carrinho (adicionar/remover itens), autenticação, autorização, paginação, listagem de pedidos.
- Controle de uso de cupom por cliente (limite de usos), cupons cumulativos ou empilhamento.
- Endpoint raiz `GET /`.
- Testes de integração/e2e.
- Qualquer feature, dependência ou arquivo não descrito aqui.

## 2. Modelo de dados (Prisma)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum CustomerType {
  REGULAR
  VIP
}

enum CouponType {
  PERCENTAGE
  FIXED
}

enum OrderStatus {
  PENDING
  PAID
  CANCELLED
}

model Customer {
  id      String       @id @default(cuid())
  name    String
  email   String
  active  Boolean      @default(true)
  type    CustomerType @default(REGULAR)
  zipCode String
  orders  Order[]
}

model Product {
  id         String      @id @default(cuid())
  name       String
  price      Float
  stock      Int
  category   String
  orderItems OrderItem[]
}

model Coupon {
  id            String     @id @default(cuid())
  code          String     @unique
  type          CouponType
  discount      Float
  expiresAt     DateTime
  active        Boolean    @default(true)
  minOrderValue Float      @default(0)
  vipOnly       Boolean    @default(false)
  category      String?
  orders        Order[]
}

model Order {
  id                   String      @id @default(cuid())
  customerId           String
  couponId             String?
  total                Float
  shippingCost         Float       @default(0)
  status               OrderStatus @default(PENDING)
  paymentTransactionId String?
  refundTransactionId  String?
  cancelledAt          DateTime?
  customer             Customer    @relation(fields: [customerId], references: [id])
  coupon               Coupon?     @relation(fields: [couponId], references: [id])
  items                OrderItem[]
}

model OrderItem {
  id        String  @id @default(cuid())
  orderId   String
  productId String
  quantity  Int
  price     Float
  order     Order   @relation(fields: [orderId], references: [id], onDelete: Cascade)
  product   Product @relation(fields: [productId], references: [id])
}
```

Observações:
- `Coupon.discount`: se `type = PERCENTAGE`, representa percentual (ex.: `10` = 10%); se `type = FIXED`, representa valor monetário.
- `Order.total` é o valor final, **incluindo frete**.
- `OrderItem.price` é o preço unitário lido do banco no momento do checkout.
- Pedidos criados pelo checkout têm `status = PAID` e `paymentTransactionId` preenchido.

## 3. Contratos externos

### Gateway de pagamento
- `POST https://api.gateway.com/process`
  - Body: `{ amount: number, cardNumber: string }`
  - Resposta: `{ status: 'PAID' | 'REFUSED', transactionId: string }`
- `POST https://api.gateway.com/refund`
  - Body: `{ transactionId: string, amount: number }`
  - Resposta: `{ success: boolean, refundId: string }`

### Serviço de frete
- `POST https://api.shipping.com/quote`
  - Body: `{ zipCode: string, items: Array<{ productId: string, quantity: number }> }`
  - Resposta: `{ cost: number, estimatedDays: number }`

### Serviço de antifraude
- `POST https://api.antifraud.com/check`
  - Body: `{ customerId: string, amount: number }`
  - Resposta: `{ approved: boolean }`

### Serviço de e-mail
- `sendOrderConfirmation(email: string, orderId: string, total: number): Promise<void>`
- `sendOrderCancellation(email: string, orderId: string, total: number): Promise<void>`

## 4. DTOs e endpoints

### POST /checkout

`CheckoutInputDto`:
```ts
{
  customerId: string;
  items: Array<{ productId: string; quantity: number }>;
  couponCode?: string;
  paymentData: { cardNumber: string };
}
```

`CheckoutOutputDto`:
```ts
{
  orderId: string;
  status: 'PAID';
  total: number;
}
```

### POST /orders/:id/cancel

`CancelOrderInputDto` (derivado do path param):
```ts
{ orderId: string }
```

`CancelOrderOutputDto`:
```ts
{
  orderId: string;
  status: 'CANCELLED';
}
```

Validação HTTP mínima:
- `customerId`: string não vazia.
- `items`: array com pelo menos 1 item; cada item com `productId` string não vazia e `quantity` inteiro `>= 1`.
- `couponCode`: string opcional.
- `paymentData.cardNumber`: string não vazia.

## 5. Regras de negócio — Checkout

Constantes:
- Desconto VIP: **10%**.
- Limite de frete grátis: **500** (com base no total após descontos de produto/cupom, antes do frete).

Fluxo de execução (nesta ordem):
1. Buscar `Customer` por `customerId`.
   - Nulo → `CustomerNotFoundException`.
   - `active === false` → `CustomerInactiveException`.
2. Para cada item, buscar `Product` por `productId`.
   - Nulo → `ProductNotFoundException`.
   - `product.stock < quantity` → `InsufficientStockException`.
   - O preço unitário usado é `product.price` vindo do banco.
3. Calcular `subtotal = Σ (product.price * quantity)`.
4. Se `customer.type === 'VIP'`, aplicar 10% de desconto: `subtotalComDescontoVip = subtotal * 0.9`. Caso contrário, `subtotalComDescontoVip = subtotal`.
5. Se `couponCode` for informado:
   - Buscar `Coupon` por `code`.
   - Nulo, `active === false` ou `expiresAt < agora` → `InvalidCouponException`.
   - `coupon.minOrderValue > subtotalComDescontoVip` → `InvalidCouponException`.
   - `coupon.vipOnly === true` e `customer.type !== 'VIP'` → `InvalidCouponException`.
   - `coupon.category` preenchido e **algum** item com `product.category !== coupon.category` → `InvalidCouponException`.
   - Calcular desconto:
     - `PERCENTAGE`: `subtotalComDescontoVip * (coupon.discount / 100)`.
     - `FIXED`: `coupon.discount`.
   - `totalComDesconto = max(0, subtotalComDescontoVip - desconto)`.
   - Guardar `coupon.id` para persistir em `Order.couponId`.
   - Se `couponCode` não for informado: `totalComDesconto = subtotalComDescontoVip`.
6. Cotar frete via serviço externo com `customer.zipCode` e os itens.
   - Falha na cotação → `ShippingQuoteException`.
   - Se `totalComDesconto >= 500`, `shippingCost = 0`; caso contrário, `shippingCost = quote.cost`.
7. `totalFinal = totalComDesconto + shippingCost`.
8. Consultar antifraude com `customer.id` e `totalFinal`.
   - `approved === false` → `FraudDetectedException`.
9. Processar pagamento com `totalFinal` e `paymentData.cardNumber`.
   - `status !== 'PAID'` → `PaymentRefusedException`.
10. Para cada item, atualizar o estoque do produto para `stock - quantity`.
11. Criar `Order` com:
    - `customerId`, `couponId?`, `total = totalFinal`, `shippingCost`, `status = 'PAID'`, `paymentTransactionId = resposta.transactionId`.
    - Criar os `OrderItem` com `productId`, `quantity` e `price` (preço unitário do banco).
12. Enviar e-mail: `sendOrderConfirmation(customer.email, order.id, totalFinal)`.
13. Retornar `{ orderId: order.id, status: 'PAID', total: totalFinal }`.

## 6. Regras de negócio — Cancelamento/reembolso

Fluxo de execução (nesta ordem):
1. Buscar `Order` por `id` (com itens e cliente).
   - Nulo → `OrderNotFoundException`.
2. Se `status !== 'PAID'` → `InvalidOrderStatusException`.
3. Solicitar reembolso ao gateway com `order.paymentTransactionId` e `order.total`.
   - `success === false` → `RefundFailedException` (sem alterar estado).
4. Para cada item do pedido, devolver ao estoque: `stock + quantity`.
5. Atualizar o pedido: `status = 'CANCELLED'`, `cancelledAt = agora`, `refundTransactionId = refundId`.
6. Enviar e-mail: `sendOrderCancellation(customer.email, order.id, order.total)`.
7. Retornar `{ orderId: order.id, status: 'CANCELLED' }`.

## 7. Exceções (nomes exatos, em inglês)

- `CustomerNotFoundException`
- `CustomerInactiveException`
- `ProductNotFoundException`
- `InsufficientStockException`
- `InvalidCouponException`
- `ShippingQuoteException`
- `FraudDetectedException`
- `PaymentRefusedException`
- `OrderNotFoundException`
- `InvalidOrderStatusException`
- `RefundFailedException`

Todas devem ser classes de exceção próprias (não usar `Error` genérico) e estender `Error`.

## 8. Cenários de teste (idênticos nos dois cenários)

Os testes devem usar exatamente estes fixtures e resultados esperados. Valores monetários são exatos (sem arredondamento adicional).

### Checkout
1. **Sucesso — VIP + cupom percentual + frete pago**
   - Cliente `c1` (VIP, ativo, `a@b.com`, CEP `58000-000`).
   - Produtos: `p1` (100, estoque 10, categoria `electronics`), `p2` (50, estoque 10, categoria `books`).
   - Itens: `p1` × 2, `p2` × 1.
   - Cupom `SAVE10` (PERCENTAGE, 10, ativo, futuro, `minOrderValue` 0, `vipOnly` false, `category` null).
   - Frete: `{ cost: 30, estimatedDays: 5 }`; antifraude aprovado; pagamento `PAID` (`tx-1`).
   - Esperado: subtotal 250 → VIP 225 → cupom 22,5 → total sem frete 202,5 → frete 30 → **total final 232,5**.
   - Estoque: `p1` 8, `p2` 9. E-mail enviado com 232,5.
2. **Sucesso — cupom FIXED + frete grátis**
   - Cliente `c2` (REGULAR, ativo).
   - Produto `p1` (600, estoque 5, `electronics`), item `p1` × 1.
   - Cupom `FIXED50` (FIXED, 50, ativo, futuro, `minOrderValue` 500, `vipOnly` false).
   - Frete 30; pagamento `PAID` (`tx-2`).
   - Esperado: 600 − 50 = 550 → frete 0 → **total 550**. Estoque `p1` 4.
3. **Sucesso — sem cupom (REGULAR)**
   - Cliente `c3` (REGULAR, ativo), produto `p1` (100, estoque 3), item `p1` × 1.
   - Frete 30; pagamento `PAID` (`tx-3`).
   - Esperado: **total 130**. Estoque `p1` 2.
4. **Cliente não encontrado** → `CustomerNotFoundException`.
5. **Cliente inativo** → `CustomerInactiveException`.
6. **Produto não encontrado** → `ProductNotFoundException`.
7. **Estoque insuficiente** (estoque 1, quantidade 2) → `InsufficientStockException`.
8. **Cupom não encontrado** → `InvalidCouponException`.
9. **Cupom inativo** → `InvalidCouponException`.
10. **Cupom expirado** (`expiresAt` no passado) → `InvalidCouponException`.
11. **Cupom abaixo do valor mínimo** (`minOrderValue` 300, subtotal 250) → `InvalidCouponException`.
12. **Cupom VIP-only com cliente REGULAR** → `InvalidCouponException`.
13. **Cupom de categoria incompatível** (`coupon.category = books`, produto `electronics`) → `InvalidCouponException`.
14. **Antifraude recusa** (`approved: false`) → `FraudDetectedException`.
15. **Pagamento recusado** (`status: 'REFUSED'`) → `PaymentRefusedException`.
16. **Falha na cotação de frete** (serviço lança erro) → `ShippingQuoteException`.
17. **Desconto maior que o total (clamp)**
    - Cliente REGULAR, produto 100 × 1, cupom FIXED 1000, frete 30, pagamento `PAID`.
    - Esperado: total após desconto 0 → frete 30 → **total 30**. Estoque decrementado.

### Cancelamento
18. **Sucesso — cancelamento/reembolso**
    - Pedido `o1` (`PAID`, total 130, `paymentTransactionId` `tx-3`), cliente `c1`, item `p1` × 1.
    - Produto `p1` estoque 2.
    - Reembolso `{ success: true, refundId: 'r-1' }`.
    - Esperado: estoque `p1` 3; pedido `CANCELLED`, `cancelledAt` preenchido, `refundTransactionId` `r-1`; e-mail de cancelamento enviado; saída `{ orderId: 'o1', status: 'CANCELLED' }`.
19. **Pedido não encontrado** → `OrderNotFoundException`.
20. **Status inválido** (pedido `PENDING`) → `InvalidOrderStatusException` (sem reembolso, estoque ou e-mail).
21. **Falha no reembolso** (`success: false`) → `RefundFailedException` (sem alterar estoque/status e sem e-mail).

## 9. Diretrizes de teste (comuns)

- Framework: Jest + ts-jest.
- **Manual mocks** com `jest.fn()` nos dois cenários (não usar fakes em memória, não usar `jest.spyOn` para persistência).
- Instanciar o SUT diretamente com `new` (não usar `Test.createTestingModule`).
- `beforeEach` obrigatório para recriar mocks e SUT.
- Todo teste deve ter os comentários `// Arrange`, `// Act`, `// Assert`.
- Uma asserção principal por comportamento + verificações de efeitos colaterais quando aplicável.
- Não usar tabelas (`it.each`) para os cenários; um `it` por cenário.
- Nomes dos testes em português, mas nomes de exceções/classes em inglês.

## 10. Definition of Done

- `npm run build` passa sem erros.
- `npm test` passa com todos os cenários.
- Nenhuma dependência, feature ou arquivo além do especificado.
- Nenhum teste e2e.
- A API expõe apenas `POST /checkout` e `POST /orders/:id/cancel`.
- O código de produção não contém regra de negócio no controller.
- O código de teste segue a seção 9.
