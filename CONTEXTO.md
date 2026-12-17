# Material 1 — Contexto da avaliação

## Objetivo da avaliação
Você foi convidado a avaliar a **testabilidade percebida** de duas implementações
da mesma API REST de checkout. Não há resposta certa ou errada: queremos saber
qual implementação você considera mais fácil de testar e manter, com base no
código disponível.

O tempo estimado de leitura e resposta é de **5 a 8 minutos**.

## O que é a API
É uma API REST para checkout de uma loja virtual, desenvolvida em NestJS,
TypeScript, Prisma, PostgreSQL e Jest. Ela expõe duas operações principais:

1. **POST /checkout** — cria um pedido de compra.
2. **POST /orders/:id/cancel** — cancela/reembolsa um pedido existente.

## Regras de negócio contempladas

### Checkout
- Validação de existência e status ativo do cliente.
- Verificação de produtos, existência e estoque suficiente.
- Aplicação de desconto de 10% para clientes VIP.
- Validação e aplicação de cupons de desconto (percentual ou valor fixo).
- Cálculo do frete com base no CEP e itens (frete grátis acima de R$ 500 após descontos).
- Verificação antifraude antes do pagamento.
- Processamento de pagamento com cartão de crédito.
- Atualização do estoque dos produtos.
- Criação do pedido com status pago.
- Envio de e-mail de confirmação.

### Cancelamento
- Validação de existência do pedido.
- Verificação de que o pedido está pago (status “PAID”).
- Estorno/reembolso do pagamento via gateway.
- Restauração do estoque dos itens do pedido.
- Atualização do pedido para status cancelado, com data e ID do reembolso.
- Envio de e-mail de cancelamento.

## Dependências externas simuladas
- Gateway de pagamento.
- Serviço de frete.
- Serviço antifraude.
- Serviço de envio de e-mails.

## Como acessar os códigos
No repositório público você encontrará duas pastas:

- **Implementação 1 — Arquitetura convencional/acoplada** (`cenario-a-acoplado/`)
- **Implementação 2 — Arquitetura Limpa (Clean Architecture)** (`cenario-b-clean-arch/`)

Você pode navegar pelos arquivos normalmente. Não é necessário instalar,
compilar ou executar nada.

## Arquivos sugeridos para leitura (por ordem)

### Implementação 1
1. `cenario-a-acoplado/src/order/order.controller.ts`
2. `cenario-a-acoplado/src/order/order.service.ts`
3. `cenario-a-acoplado/src/order/order.service.spec.ts`
4. `cenario-a-acoplado/src/order/order.module.ts`
5. `cenario-a-acoplado/src/order/dto/*` e `cenario-a-acoplado/src/order/exceptions/*`

### Implementação 2
1. `cenario-b-clean-arch/src/presentation/order.controller.ts`
2. `cenario-b-clean-arch/src/application/use-cases/checkout/checkout.use-case.ts`
3. `cenario-b-clean-arch/src/application/use-cases/cancel-order/cancel-order.use-case.ts`
4. `cenario-b-clean-arch/src/application/use-cases/checkout/checkout.use-case.spec.ts`
5. `cenario-b-clean-arch/src/application/use-cases/cancel-order/cancel-order.use-case.spec.ts`
6. `cenario-b-clean-arch/src/order.module.ts`

Os demais arquivos (DTOs, entidades, portas, adaptadores, repositórios, exceções)
estão disponíveis para consulta se você quiser aprofundar.

## Instruções finais
- Leia primeiro a Implementação 1, depois a Implementação 2.
- Considere principalmente: facilidade de entender as regras, isolamento da
  infraestrutura, quantidade de dependências simuladas e trabalho para preparar
  os testes.
- Não compartilhe suas respostas com outros avaliadores.
- O formulário é anônimo e não coleta seu nome ou e-mail.
