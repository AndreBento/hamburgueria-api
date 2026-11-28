# Hamburgueria API

**Comece pelo [MANUAL_INSTALACAO.md](MANUAL_INSTALACAO.md)** (instalação, Pix, roteiro de testes e produção).
Instalação rápida: `npm install`, `docker compose up -d`, `psql "$DATABASE_URL" -f db/install.sql`, `npm run dev`.

## Rodar
```
npm install
createdb hamburgueria && psql -d hamburgueria -f db/schema.sql
cp .env.example .env.local
npm run dev
```

## Rotas
| Método | Rota | Para quê |
|---|---|---|
| GET | /api/menu | cardápio público |
| POST | /api/orders | cria pedido (online, mesa, balcão) |
| GET | /api/orders?status=novo,aceito | fila do KDS e da gestão |
| PATCH | /api/orders/:id/status | muda status (valida transição, grava histórico) |
| GET | /api/stream/orders | SSE: avisa KDS/PDV em tempo real |

## Testar
```
curl localhost:3000/api/menu
curl -X PATCH localhost:3000/api/orders/<id>/status \
  -H 'content-type: application/json' -d '{"status":"aceito"}'
```

## Próximos passos
1. Login da equipe (JWT) e papéis nas rotas de status
2. Webhook de pagamento: `aguardando_pagamento → novo`
3. Telas: /kds, /pdv, /admin, /mesa/[token]
4. Seed de produtos e opções

## Seed de teste
```
psql -d hamburgueria -f db/seed.sql
curl localhost:3000/api/menu
```
Mesas 1 a 5 com tokens `demo-mesa-1` ... `demo-mesa-5` (só para testes).

## KDS
Abra `http://localhost:3000/kds` na tela da cozinha. Mostra 4 colunas (Novos, Aceitos,
Em preparo, Prontos), avisa pedido novo por SSE (com som, depois de clicar em "Ativar som"),
destaca atrasos (amarelo a partir de 10 min, vermelho a partir de 15) e avança o status com um toque.

## Tela do cliente (pedido pela mesa)
Abra `http://localhost:3000/mesa/demo-mesa-1` (o token vem do QR code da mesa).
Cardápio por categoria, adicionais, escolha obrigatória (ponto da carne), carrinho, envio do
pedido e acompanhamento do status (`GET /api/orders/:id?token=...`, atualizado a cada 8 s).
Pagamento da mesa é feito no caixa (PDV). Pedido online com pagamento fica para depois.

## PDV (caixa)
```
psql -d hamburgueria -f db/seed_usuario.sql   # usuário de teste para abrir o caixa
```
Abra `http://localhost:3000/pdv`. Abrir caixa (troco inicial) → ver contas das mesas e
pedidos de balcão → receber (dinheiro com troco, cartão, Pix; dá para dividir a conta) →
fechar caixa com conferência da gaveta. "Novo pedido" lança pedido de balcão ou de uma mesa.
Cartão e Pix são só registrados (confirmação manual); integração com gateway fica para depois.
Pedidos de mesa agora entram na comanda aberta da mesa e a conta fecha quando é paga por inteiro.

## Admin e senhas
```
# em .env.local
ADMIN_PASSWORD=...   # protege /admin
STAFF_PASSWORD=...   # protege /kds e /pdv (a senha do admin também vale)
npm install          # novo pacote: qrcode
```
O navegador pede usuário e senha (usuário livre, vale a senha). Em produção, sem as senhas
definidas, essas áreas respondem 503. Ficam protegidas: telas `/admin`, `/kds`, `/pdv`, as APIs
`/api/admin/*`, `/api/pdv/*`, `/api/stream/*`, a fila (`GET /api/orders`) e a troca de status.
Continuam públicos: cardápio, tela da mesa, criar pedido e acompanhar o próprio pedido (por token).

`/admin`: **Cardápio** (categorias, produtos, preço, ativo/disponível hoje, opções e adicionais),
**Mesas e QR** (criar mesa, QR com token aleatório, imprimir, gerar novo QR) e **Relatório**
(faturamento, pedidos, ticket médio, cancelados, tempo até ficar pronto, recebido por método, mais vendidos).
Nada é apagado: itens são desativados, para não quebrar pedidos antigos.

## Pedido online com Pix (Mercado Pago)
```
psql -d hamburgueria -f db/migration_002_online.sql
```
1. Crie uma aplicação em https://www.mercadopago.com.br/developers e copie o **Access Token** (comece pelo de teste).
2. Em *Webhooks*, configure a URL `APP_URL/api/webhooks/mercadopago` com o evento **Pagamentos** e copie a **assinatura secreta**.
3. Preencha `APP_URL`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `TAXA_ENTREGA_CENTAVOS` no `.env.local`.
4. Localmente, o Mercado Pago precisa alcançar seu computador: use um túnel (ex.: ngrok) e coloque o endereço dele em `APP_URL`.
5. Abra `/pedido`.

Fluxo: cliente monta o pedido, informa dados e aceita os termos → pedido nasce `aguardando_pagamento` →
`POST /api/pagamento/pix` gera o Pix → o cliente paga → o webhook (assinatura validada, status conferido
direto no Mercado Pago, valor conferido) muda o pedido para `novo` → aparece no KDS. A taxa de entrega e os
preços são sempre calculados no servidor. `/termos` é só um MODELO: revise com um advogado.

## Configurações da loja (admin > Loja)
```
psql -d hamburgueria -f db/migration_003_loja.sql
```
No `/admin`, aba **Loja**: nome, endereço, telefone, CNPJ (opcional), **horário de atendimento** por dia da
semana (aceita expediente que passa da meia-noite), chave **"Aceitando pedidos online"** para pausar na hora e
**taxa de entrega** (substitui `TAXA_ENTREGA_CENTAVOS`, que vira só o valor inicial de reserva).
Fora do horário ou com a chave desligada, `/pedido` mostra o aviso, bloqueia o envio e a API recusa pedido
online (409). Pedidos de mesa e PDV não dependem do horário. O fuso é `America/Sao_Paulo` (`lib/loja.ts`).
O nome, endereço, telefone e horários aparecem no rodapé das telas do cliente e em `/termos`.
