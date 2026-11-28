# Manual de instalação e testes: Sistema da Hamburgueria

Pedido online (Pix), pedido por QR da mesa, PDV, KDS (cozinha), gestão de cardápio, mesas e configurações da loja.
Stack: Next.js 14 (telas + API) e PostgreSQL.

> **Estado do projeto (leia primeiro).** O código foi escrito e revisado, e a **sintaxe de todos os arquivos
> TypeScript foi verificada sem erros**. Porém ele **nunca foi executado de ponta a ponta**: não foi compilado com as
> dependências reais (`npm run build`) nem testado com banco ou Mercado Pago. Na primeira rodada, podem aparecer
> erros de tipos ou pequenos bugs. Siga o **roteiro de testes (seção 7)** antes de usar com clientes e dinheiro de verdade.

---

## 1. O que o sistema tem

| Tela | Endereço | Quem usa | Acesso |
|---|---|---|---|
| Pedido online (entrega/retirada, Pix) | `/pedido` | cliente | público |
| Pedido pela mesa (QR code) | `/mesa/<token>` | cliente na loja | público |
| Cozinha (KDS) | `/kds` | cozinha | senha da equipe |
| PDV (caixa, contas, recebimento) | `/pdv` | caixa | senha da equipe |
| Admin (cardápio, loja, mesas e QR, relatório) | `/admin` | dono/gerente | senha do admin |
| Termos e privacidade (modelo) | `/termos` | cliente | público |

## 2. Requisitos

- **Node.js 18.17 ou mais novo** (recomendado 20 LTS) e npm. https://nodejs.org
- **PostgreSQL 13 ou mais novo** (o projeto usa `gen_random_uuid()`, nativo a partir do 13).
  Opção mais simples: **Docker** (já incluso `docker-compose.yml`). Alternativa: instalar o PostgreSQL normalmente.
- Para o Pix: conta no **Mercado Pago** (seção 6).
- Para testar o Pix na sua máquina: um túnel HTTPS, como o **ngrok**.

## 3. Instalação local (passo a passo)

**3.1. Descompacte** o `hamburgueria-api.zip` e entre na pasta:
```
cd hamburgueria-api
```

**3.2. Instale as dependências**
```
npm install
```

**3.3. Suba o banco**

*Com Docker (recomendado):*
```
docker compose up -d
```
*Sem Docker:* crie um banco vazio chamado `hamburgueria` no seu PostgreSQL e anote usuário e senha.

**3.4. Crie o arquivo de configuração**
```
cp .env.example .env.local
```
(No Windows: copie o arquivo `.env.example` e renomeie a cópia para `.env.local`.)
Abra o `.env.local` e confira ao menos estas linhas (valores do Docker acima):
```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/hamburgueria
ADMIN_PASSWORD=escolha-uma-senha
STAFF_PASSWORD=escolha-outra-senha
```
(As variáveis do Pix podem ficar para a seção 6.)

**3.5. Instale as tabelas e os dados de exemplo (um comando só)**
```
psql "postgres://postgres:postgres@localhost:5432/hamburgueria" -f db/install.sql
```
Isso roda, em ordem: `schema.sql`, `migration_002_online.sql`, `migration_003_loja.sql`, `seed.sql` (12 produtos de
exemplo e mesas 1 a 5) e `seed_usuario.sql` (usuário de caixa de teste).
Se não tiver o `psql` instalado: com Docker use
`docker compose exec -T db psql -U postgres -d hamburgueria < db/install.sql` (no Windows PowerShell, use o
`psql` do instalador do PostgreSQL). **Rode uma vez só**, em banco vazio.

**3.5.1. Se for rodar os arquivos separadamente**, esta é a ordem: `schema.sql` → `migration_002_online.sql` →
`migration_003_loja.sql` → `seed.sql` → `seed_usuario.sql`.

**3.6. Inicie o sistema**
```
npm run dev
```
Abra http://localhost:3000/admin (usuário: qualquer um; senha: a do `ADMIN_PASSWORD`).

**Testar no celular, na mesma rede Wi-Fi:** rode `npm run dev -- -H 0.0.0.0` e abra `http://IP-DO-SEU-PC:3000`.
Funciona, mas copiar o código Pix e alguns recursos do navegador só funcionam em HTTPS (use o ngrok se precisar).

## 4. Variáveis de ambiente (`.env.local`)

| Variável | Obrigatória | Para quê |
|---|---|---|
| `DATABASE_URL` | sim | conexão com o PostgreSQL |
| `ADMIN_PASSWORD` | sim em produção | senha do `/admin` (vale também para KDS/PDV) |
| `STAFF_PASSWORD` | sim em produção | senha do `/kds` e `/pdv` |
| `APP_URL` | para o Pix | endereço público com https (o Mercado Pago chama o webhook neste endereço) |
| `MP_ACCESS_TOKEN` | para o Pix | Access Token da aplicação no Mercado Pago |
| `MP_WEBHOOK_SECRET` | para o Pix | assinatura secreta do webhook |
| `TAXA_ENTREGA_CENTAVOS` | não | valor inicial de reserva da taxa (a taxa real fica em Admin > Loja) |
| `PIX_EXPIRA_MIN` | não | validade do Pix em minutos (padrão 30) |

Sem `ADMIN_PASSWORD`/`STAFF_PASSWORD`: em desenvolvimento as áreas ficam abertas; **em produção respondem erro 503**.
Nunca publique o `.env.local` (já está no `.gitignore`).

## 5. Primeiro uso (configurando a loja)

1. **Admin > Loja:** nome, endereço, telefone, **horário de atendimento**, taxa de entrega. Salve.
2. **Admin > Cardápio:** troque os produtos de exemplo pelos seus (preço, descrição, foto por URL, adicionais).
   Use "Ativo" para tirar do cardápio e "Hoje" para marcar que acabou o estoque do dia.
3. **Admin > Mesas e QR:** crie as mesas reais, confira o campo "Endereço do site" (deve ser o domínio público, não
   localhost) e imprima os QR codes. As mesas de exemplo (`demo-mesa-1` a `5`) usam tokens de teste: **desative-as**
   ou gere novo QR antes de produção.
4. **Cozinha:** abra `/kds` na tela da cozinha e clique em "Ativar som" uma vez.
5. **Caixa:** abra `/pdv` e "Abrir caixa" com o troco inicial.

## 6. Pix com Mercado Pago

1. Crie uma conta e uma **aplicação** em https://www.mercadopago.com.br/developers.
2. Copie o **Access Token** (comece pelo de **teste**) para `MP_ACCESS_TOKEN`.
3. Em **Webhooks**, informe a URL `https://SEU-DOMINIO/api/webhooks/mercadopago`, marque o evento
   **Pagamentos** e copie a **assinatura secreta** para `MP_WEBHOOK_SECRET`.
4. Defina `APP_URL=https://SEU-DOMINIO` (sem barra no final).
5. **Na sua máquina:** rode `ngrok http 3000`, use o endereço https que ele mostrar em `APP_URL` e no webhook, e
   reinicie o `npm run dev`.
6. Teste em `/pedido` (seção 7, bloco E). Consulte a documentação do Mercado Pago sobre como simular a aprovação
   de um Pix em ambiente de teste. Se não for possível, faça um teste real com um produto de R$ 1,00 e estorne depois.

Segurança já implementada: assinatura do webhook validada, status do pagamento conferido direto no Mercado Pago,
valor conferido e preços/taxa sempre calculados no servidor. Pagamento aprovado para pedido já cancelado só gera um
aviso no log (`ATENÇÃO: ...`): o **estorno é manual**.

## 7. Roteiro de testes de ponta a ponta

Marque cada item. Use duas janelas: uma com `/kds` e outra com o cliente. Os exemplos usam `-u admin:SENHA`.

**A. Preparação**
- [ ] `npm run dev` sobe sem erro. `http://localhost:3000/api/menu` mostra o cardápio em JSON.
- [ ] `/admin` pede senha; a senha errada é recusada; a certa entra.

**B. Admin**
- [ ] Loja: salvar nome, endereço, telefone e horários. Recarregar a página e conferir que ficou salvo.
- [ ] Cardápio: criar categoria e produto com adicionais; desmarcar "Hoje" faz o produto sumir de `/pedido`.
- [ ] Mesas: criar a mesa 6; o QR aparece; "Novo QR" invalida o antigo (o link antigo dá erro ao enviar pedido).

**C. Pedido pela mesa → cozinha → caixa**
- [ ] Abrir `/mesa/demo-mesa-1`, pedir um hambúrguer de carne (exige escolher o ponto) e enviar.
- [ ] O pedido aparece no `/kds` em até 1 segundo, com som, na coluna "Novos", mostrando "Mesa 1" e as opções.
- [ ] No KDS: Aceitar → Iniciar preparo → Pronto. No celular do cliente o status acompanha (atualiza a cada ~6 s).
- [ ] Pedir de novo na mesma mesa: aparece na **mesma conta** no PDV.
- [ ] `/pdv` > Abrir caixa com troco R$ 50,00. Aba Contas: "Mesa 1" com os dois pedidos somados.
- [ ] Receber **parte** em dinheiro (com valor recebido maior: aparece o troco) e o resto no cartão/Pix.
      A conta some quando o restante chega a zero.
- [ ] Tentar receber valor maior que o restante: é recusado.
- [ ] Fechar o caixa informando o dinheiro contado: o resumo mostra esperado (troco + dinheiro recebido) e a diferença.

**D. Balcão**
- [ ] PDV > Novo pedido > Balcão: lançar item; aparece no KDS; aparece em Contas como "Balcão #n"; receber.

**E. Pedido online**
- [ ] Admin > Loja: desmarcar "Aceitando pedidos online": `/pedido` mostra o aviso e bloqueia o envio.
      (Teste também com horário fora do expediente.) Reativar.
- [ ] Pedido para **retirada**: preencher dados, aceitar os termos, "Pagar com Pix": aparecem QR e "copia e cola".
- [ ] Pagar o Pix (ver seção 6): a tela muda sozinha para "Pagamento confirmado" e o pedido aparece no KDS
      com nome e telefone do cliente.
- [ ] Pedido para **entrega**: o resumo mostra a taxa; o KDS mostra o endereço.
- [ ] Deixar um Pix expirar (ou usar `PIX_EXPIRA_MIN=5`): o botão "Gerar novo Pix" funciona.
- [ ] Admin > Relatório: faturamento, pedidos e "recebido por método" (Pix) batem com o que foi feito.

**F. Segurança** (sem enviar senha, devem dar **401**)
- [ ] `curl -i localhost:3000/api/orders` (fila) · `curl -i -X PATCH localhost:3000/api/orders/QUALQUER/status`
- [ ] Abrir `/kds`, `/pdv`, `/admin` em janela anônima: pedem senha.
- [ ] Públicos (devem funcionar sem senha): `/api/menu`, `/api/loja`, `/pedido`, `/mesa/<token>`.
- [ ] `GET /api/orders/<id>` sem o `?token=` correto devolve 404.

**G. Regras**
- [ ] Transição inválida (ex.: de "novo" direto para "pronto") responde 409:
      `curl -u admin:SENHA -X PATCH localhost:3000/api/orders/<id>/status -H 'content-type: application/json' -d '{"status":"pronto"}'`
- [ ] Cancelamento sem motivo é recusado; com motivo funciona (até "em preparo").
- [ ] Enviar o mesmo pedido duas vezes com a mesma `chave_idempotencia` devolve o mesmo pedido (não duplica).
- [ ] Adulterar preço/taxa no corpo do pedido não tem efeito (o servidor recalcula).

## 8. Colocar no ar (servidor Linux, Ubuntu 22.04/24.04)

**8.1. Pacotes**
```
sudo apt update && sudo apt install -y postgresql nginx certbot python3-certbot-nginx
# Node 20: https://nodejs.org (ou via nvm). Depois: sudo npm i -g pm2
```
**8.2. Banco**
```
sudo -u postgres psql -c "CREATE USER hamb WITH PASSWORD 'SENHA-FORTE';"
sudo -u postgres psql -c "CREATE DATABASE hamburgueria OWNER hamb;"
psql "postgres://hamb:SENHA-FORTE@localhost:5432/hamburgueria" -f db/install.sql
```
**Antes de abrir ao público:** apague os dados de exemplo (produtos e mesas `demo-mesa-*`) pelo Admin.
**8.3. Projeto** (copie a pasta para o servidor, por exemplo `/srv/hamburgueria`)
```
cd /srv/hamburgueria && npm ci && cp .env.example .env.local   # edite com os valores reais
npm run build
pm2 start npm --name hamburgueria -- start
pm2 save && pm2 startup        # siga a instrução que aparecer
```
**8.4. Nginx** (`/etc/nginx/sites-available/hamburgueria`, depois ative e recarregue). O bloco `/api/stream/`
é **obrigatório** para o KDS receber pedidos em tempo real:
```
server {
  server_name seu-dominio.com.br;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  location /api/stream/ {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 1h;
  }
}
```
```
sudo ln -s /etc/nginx/sites-available/hamburgueria /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d seu-dominio.com.br     # HTTPS (obrigatório: as senhas trafegam no navegador)
```
**8.5. Firewall:** libere só 22, 80 e 443 (`sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable`).
**8.6. Atualizar o sistema:** copie os arquivos novos, `npm ci && npm run build && pm2 restart hamburgueria`.
Mudanças no banco chegam como novos arquivos `migration_00X_*.sql`: rode cada um uma vez.

**8.7. Backup diário do banco** (crie `~/.pgpass` com a senha para não pedir senha no cron):
```
0 4 * * * pg_dump -U hamb -h localhost hamburgueria | gzip > /var/backups/hamburgueria-$(date +\%F).sql.gz
```
Copie os backups para fora do servidor e **teste restaurar** de vez em quando.

## 9. Problemas comuns

| Sintoma | Causa provável |
|---|---|
| `ECONNREFUSED` ou erro de conexão | PostgreSQL desligado ou `DATABASE_URL` errada |
| `relation "..." does not exist` | faltou rodar `db/install.sql` (ou uma migration) |
| `type ... already exists` ao instalar | banco já instalado: não rode o `install.sql` de novo |
| `/admin` responde 503 em produção | faltam `ADMIN_PASSWORD` e `STAFF_PASSWORD` |
| Admin > Loja diz "Rode primeiro db/migration_003_loja.sql" | migration 003 não foi aplicada |
| KDS não recebe pedido na hora (só ao recarregar) | Nginx sem o bloco `/api/stream/` (ou proxy fazendo buffer) |
| KDS sem som | clicar em "Ativar som" (o navegador exige um clique) |
| "Pagamento indisponível no momento" | falta `APP_URL` |
| Pix gera, mas o pedido não sai de "aguardando pagamento" | webhook não chegou: confira URL pública, `MP_WEBHOOK_SECRET` e o log (`pm2 logs`) |
| "A loja não está recebendo pedidos online" | horário fora do expediente ou chave de pausa em Admin > Loja |
| Erro de TypeScript no `npm run build` | me envie a mensagem; pode ser um ajuste pequeno |

## 10. O que ainda não existe

- **Nota fiscal (NFC-e)** e **impressão** de comanda/cupom.
- **Cartão online** (só Pix). Cartão e Pix no PDV são apenas registrados (conferência manual na maquininha/app).
- **Usuários individuais** com login (hoje há 2 senhas compartilhadas: equipe e admin). O histórico de "quem mudou o status" fica vazio.
- **Taxa de entrega por bairro** (hoje é uma taxa única), cupons, estoque, divisão de conta por item.
- **Cancelamento automático** de pedidos online que ficam sem pagar; **estorno** automático.
- **Upload de fotos** (hoje só URL de imagem). **Sangria/suprimento** de caixa.
- **/termos é um modelo:** peça revisão a um advogado (LGPD) antes de ir ao ar.
- Testes automatizados.

## 11. Mapa das rotas

Públicas: `GET /api/menu`, `GET /api/loja`, `GET /api/config`, `POST /api/orders`, `GET /api/orders/:id?token=`,
`POST /api/pagamento/pix`, `POST /api/webhooks/mercadopago` (valida assinatura).
Equipe (senha): `GET /api/orders`, `PATCH /api/orders/:id/status`, `GET /api/stream/orders`, `/api/pdv/*`, telas `/kds`, `/pdv`.
Admin (senha): `/api/admin/*`, tela `/admin`.
