-- =====================================================================
-- Hamburgueria: modelo de banco (PostgreSQL 13+)
-- Dinheiro em CENTAVOS (inteiro). IDs em UUID.
-- Rodar: psql -d hamburgueria -f schema_hamburgueria.sql
-- =====================================================================

BEGIN;

-- ---------- Enums ----------------------------------------------------
CREATE TYPE canal_pedido   AS ENUM ('online', 'mesa', 'balcao');
CREATE TYPE tipo_pedido    AS ENUM ('entrega', 'retirada', 'local');
CREATE TYPE status_pedido  AS ENUM (
  'aguardando_pagamento', 'novo', 'aceito', 'em_preparo',
  'pronto', 'finalizado', 'cancelado'
);
CREATE TYPE metodo_pagamento AS ENUM ('pix', 'cartao', 'dinheiro');
CREATE TYPE status_pagamento AS ENUM ('pendente', 'pago', 'falhou', 'estornado');
CREATE TYPE papel_usuario  AS ENUM ('caixa', 'cozinha', 'admin');
CREATE TYPE status_comanda AS ENUM ('aberta', 'fechada');

-- ---------- Usuários (equipe) ---------------------------------------
CREATE TABLE usuario (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        text NOT NULL,
  email       text NOT NULL UNIQUE,
  senha_hash  text NOT NULL,
  papel       papel_usuario NOT NULL,
  ativo       boolean NOT NULL DEFAULT true,
  criado_em   timestamptz NOT NULL DEFAULT now()
);

-- ---------- Cardápio -------------------------------------------------
CREATE TABLE categoria (
  id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome   text NOT NULL,
  ordem  integer NOT NULL DEFAULT 0,
  ativa  boolean NOT NULL DEFAULT true
);

CREATE TABLE produto (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  categoria_id     uuid NOT NULL REFERENCES categoria(id),
  nome             text NOT NULL,
  descricao        text,
  preco            integer NOT NULL CHECK (preco >= 0),
  foto_url         text,
  ativo            boolean NOT NULL DEFAULT true,   -- nunca apagar, só desativar
  disponivel_hoje  boolean NOT NULL DEFAULT true,   -- acabou o estoque do dia
  criado_em        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_produto_categoria ON produto(categoria_id);

-- Adicionais e escolhas do produto (queijo extra, ponto da carne...)
CREATE TABLE opcao (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id   uuid NOT NULL REFERENCES produto(id),
  nome         text NOT NULL,
  preco_extra  integer NOT NULL DEFAULT 0 CHECK (preco_extra >= 0),
  obrigatoria  boolean NOT NULL DEFAULT false,
  ativa        boolean NOT NULL DEFAULT true
);
CREATE INDEX idx_opcao_produto ON opcao(produto_id);

-- ---------- Clientes e mesas ----------------------------------------
CREATE TABLE cliente (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome              text NOT NULL,
  telefone          text,
  endereco          text,
  aceite_termos_em  timestamptz,   -- aceite de termos/LGPD
  criado_em         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_cliente_telefone ON cliente(telefone);

CREATE TABLE mesa (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero    integer NOT NULL UNIQUE,
  token_qr  text NOT NULL UNIQUE,   -- usado na URL do QR code
  ativa     boolean NOT NULL DEFAULT true
);

-- Conta da mesa: agrupa vários pedidos e permite dividir a conta
CREATE TABLE comanda (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mesa_id     uuid NOT NULL REFERENCES mesa(id),
  status      status_comanda NOT NULL DEFAULT 'aberta',
  aberta_em   timestamptz NOT NULL DEFAULT now(),
  fechada_em  timestamptz
);
-- Só uma comanda aberta por mesa
CREATE UNIQUE INDEX uq_comanda_aberta_por_mesa
  ON comanda(mesa_id) WHERE status = 'aberta';

-- ---------- Caixa ----------------------------------------------------
CREATE TABLE caixa (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id     uuid NOT NULL REFERENCES usuario(id),
  aberto_em      timestamptz NOT NULL DEFAULT now(),
  fechado_em     timestamptz,
  valor_inicial  integer NOT NULL DEFAULT 0 CHECK (valor_inicial >= 0),
  valor_contado  integer CHECK (valor_contado >= 0)   -- conferido no fechamento
);
-- Só um caixa aberto por usuário
CREATE UNIQUE INDEX uq_caixa_aberto_por_usuario
  ON caixa(usuario_id) WHERE fechado_em IS NULL;

-- ---------- Pedidos --------------------------------------------------
CREATE TABLE pedido (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero           bigint GENERATED ALWAYS AS IDENTITY,   -- número amigável p/ cozinha
  canal            canal_pedido NOT NULL,
  tipo             tipo_pedido NOT NULL,
  status           status_pedido NOT NULL DEFAULT 'novo',
  cliente_id       uuid REFERENCES cliente(id),
  mesa_id          uuid REFERENCES mesa(id),
  comanda_id       uuid REFERENCES comanda(id),
  taxa_entrega     integer NOT NULL DEFAULT 0 CHECK (taxa_entrega >= 0),
  desconto         integer NOT NULL DEFAULT 0 CHECK (desconto >= 0),
  total            integer NOT NULL CHECK (total >= 0),
  observacao       text,
  chave_idempotencia text UNIQUE,   -- evita pedido duplicado (clique duplo/queda de rede)
  token_acesso     text NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', ''), -- cliente acompanha sem conta
  motivo_cancelamento text,
  criado_em        timestamptz NOT NULL DEFAULT now(),
  atualizado_em    timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT ck_pedido_mesa     CHECK (canal <> 'mesa' OR mesa_id IS NOT NULL),
  CONSTRAINT ck_pedido_entrega  CHECK (tipo <> 'entrega' OR cliente_id IS NOT NULL),
  CONSTRAINT ck_pedido_cancel   CHECK (status <> 'cancelado' OR motivo_cancelamento IS NOT NULL)
);
-- Fila do KDS e da gestão de pedidos
CREATE INDEX idx_pedido_status_criado ON pedido(status, criado_em);
CREATE INDEX idx_pedido_cliente       ON pedido(cliente_id);
CREATE INDEX idx_pedido_comanda       ON pedido(comanda_id);

CREATE TABLE item_pedido (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id       uuid NOT NULL REFERENCES pedido(id) ON DELETE CASCADE,
  produto_id      uuid NOT NULL REFERENCES produto(id),
  quantidade      integer NOT NULL CHECK (quantidade > 0),
  preco_unitario  integer NOT NULL CHECK (preco_unitario >= 0),  -- preço congelado
  observacao      text                                           -- "sem cebola"
);
CREATE INDEX idx_item_pedido ON item_pedido(pedido_id);

CREATE TABLE item_opcao (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_pedido_id  uuid NOT NULL REFERENCES item_pedido(id) ON DELETE CASCADE,
  opcao_id        uuid NOT NULL REFERENCES opcao(id),
  preco_extra     integer NOT NULL DEFAULT 0 CHECK (preco_extra >= 0)  -- preço congelado
);
CREATE INDEX idx_item_opcao ON item_opcao(item_pedido_id);

-- ---------- Operação -------------------------------------------------
CREATE TABLE historico_status (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id   uuid NOT NULL REFERENCES pedido(id) ON DELETE CASCADE,
  status      status_pedido NOT NULL,
  usuario_id  uuid REFERENCES usuario(id),   -- nulo quando a mudança é do sistema/cliente
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_historico_pedido ON historico_status(pedido_id, criado_em);

CREATE TABLE pagamento (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id   uuid NOT NULL REFERENCES pedido(id),
  caixa_id    uuid REFERENCES caixa(id),     -- preenchido em pagamentos no PDV
  metodo      metodo_pagamento NOT NULL,
  valor       integer NOT NULL CHECK (valor > 0),
  status      status_pagamento NOT NULL DEFAULT 'pendente',
  id_externo  text UNIQUE,                   -- id do gateway (webhook)
  criado_em   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_pagamento_pedido ON pagamento(pedido_id);
CREATE INDEX idx_pagamento_caixa  ON pagamento(caixa_id);

-- ---------- Atualiza "atualizado_em" do pedido -----------------------
CREATE OR REPLACE FUNCTION fn_touch_pedido() RETURNS trigger AS $$
BEGIN
  NEW.atualizado_em := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_touch_pedido
  BEFORE UPDATE ON pedido
  FOR EACH ROW EXECUTE FUNCTION fn_touch_pedido();

-- ---------- Dados iniciais de exemplo (opcional) ---------------------
INSERT INTO categoria (nome, ordem) VALUES
  ('Hambúrgueres', 1), ('Acompanhamentos', 2), ('Bebidas', 3);

COMMIT;
