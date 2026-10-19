# Prompt — Cenário A (Acoplado)

Atue como um desenvolvedor NestJS especialista. Implemente a API de checkout descrita na especificação compartilhada, seguindo a arquitetura **acoplada** definida abaixo.

## 1. Contexto e limites

- Leia integralmente o `SPEC.md` na raiz do repositório (`../SPEC.md` a partir desta pasta). Ele é a fonte única de verdade.
- Trabalhe **somente** na pasta `cenario-a-acoplado`. Não leia nem referencie `cenario-b-clean-arch`.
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

## 3. Arquitetura (acoplada)

- Toda a lógica de negócio, acesso ao banco e chamadas externas ficam em `OrderService`.
- Injete diretamente:
  - `PrismaService` para Customer, Product, Coupon, Order e OrderItem.
  - `HttpService` do `@nestjs/axios` para pagamento, reembolso, frete e antifraude, usando `firstValueFrom` do RxJS.
  - `EmailService` para os e-mails.
- **Não** crie portas, interfaces de repositório, casos de uso separados, entidades de domínio, adapters ou camadas extras.
- O controller deve ser fino: valida o DTO e delega ao `OrderService`, sem regra de negócio.

## 4. Estrutura de arquivos

```text
src/
  app.module.ts                 (importa OrderModule)
  main.ts                       (não alterar)
  order/
    order.module.ts
    order.controller.ts
    order.service.ts
    order.service.spec.ts
    email.service.ts
    prisma.service.ts
    dto/
      checkout-input.dto.ts
      checkout-output.dto.ts
      cancel-order-output.dto.ts
    exceptions/
      order.exception.ts
```

- `PrismaService` estende `PrismaClient` e implementa `OnModuleInit`/`OnModuleDestroy`.
- `EmailService` implementa `sendOrderConfirmation` e `sendOrderCancellation` (simulados, `Promise<void>`).
- `OrderModule`: `imports: [HttpModule.register({})]`, `controllers: [OrderController]`, `providers: [OrderService, PrismaService, EmailService]`.
- `AppModule`: `imports: [OrderModule]`.

## 5. Controller e DTOs

- `OrderController` com `@Controller()`:
  - `@Post('checkout')` → `orderService.checkout(input)`.
  - `@Post('orders/:id/cancel')` → `orderService.cancel(id)`.
- `CheckoutInputDto` com `class-validator`:
  - `customerId`: `@IsString()` + `@IsNotEmpty()`.
  - `items`: `@IsArray()` + `@ArrayMinSize(1)` + `@ValidateNested({ each: true })` + `@Type(() => CheckoutItemDto)`; `CheckoutItemDto` com `productId` (`@IsString`/`@IsNotEmpty`) e `quantity` (`@IsInt`/`@Min(1)`).
  - `couponCode`: `@IsOptional()` + `@IsString()`.
  - `paymentData`: `@ValidateNested()` + `@Type(() => PaymentDataDto)`; `PaymentDataDto` com `cardNumber` (`@IsString`/`@IsNotEmpty`).
- `ValidationPipe` já está no `main.ts`; não adicionar outro.
- O controller não contém regra de negócio.

## 6. Testes

- Arquivo `src/order/order.service.spec.ts`.
- No `beforeEach`, recrie os mocks e instancie o SUT com `new OrderService(prismaMock as ..., httpMock as ..., emailMock as ...)`. **Não** use `Test.createTestingModule`.
- Use **manual mocks** com `jest.fn()`; não use fakes em memória; não use `jest.spyOn` para persistência.
- Mocke `PrismaService` com a forma exata dos métodos usados pelo service (incluindo `order.findUnique` com `include` de itens/cliente, se for o caso).
- Mocke `HttpService.post` retornando `of({ data: ... })` do RxJS, diferenciando as URLs de pagamento, reembolso, frete e antifraude.
- Mocke `EmailService` com `jest.fn()`.
- Todo `it` deve ter `// Arrange`, `// Act` e `// Assert`.
- Um `it` por cenário da SPEC (21 no total); **não** use `it.each`.
- Verifique efeitos colaterais: chamadas de atualização de estoque, criação do pedido, e-mail, reembolso e ausência de efeitos nos cenários de erro.
- **Não** crie testes e2e.

## 7. Definition of Done

- `npm run build` e `npm test` passam.
- 21 cenários implementados.
- Nenhuma feature/dependência extra.
- No relatório final, liste os arquivos criados/alterados e o número de iterações. Não inclua explicações longas.
