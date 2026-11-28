-- Configurações da loja (linha única). Rodar uma vez:
-- psql -d hamburgueria -f db/migration_003_loja.sql
CREATE TABLE IF NOT EXISTS loja_config (
  id                boolean PRIMARY KEY DEFAULT true CHECK (id),   -- garante uma única linha
  nome              text NOT NULL DEFAULT 'Minha Hamburgueria',
  endereco          text,
  telefone          text,
  cnpj              text,
  -- dia: 0 = domingo ... 6 = sábado. Se "fecha" <= "abre", o expediente vai até a madrugada seguinte.
  horarios          jsonb NOT NULL DEFAULT '[
    {"dia":0,"aberto":true,"abre":"18:00","fecha":"23:00"},
    {"dia":1,"aberto":true,"abre":"18:00","fecha":"23:00"},
    {"dia":2,"aberto":true,"abre":"18:00","fecha":"23:00"},
    {"dia":3,"aberto":true,"abre":"18:00","fecha":"23:00"},
    {"dia":4,"aberto":true,"abre":"18:00","fecha":"23:00"},
    {"dia":5,"aberto":true,"abre":"18:00","fecha":"23:00"},
    {"dia":6,"aberto":true,"abre":"18:00","fecha":"23:00"}]'::jsonb,
  aceitando_pedidos boolean NOT NULL DEFAULT true,   -- chave para pausar pedidos online
  taxa_entrega      integer NOT NULL DEFAULT 0 CHECK (taxa_entrega >= 0),   -- centavos
  atualizado_em     timestamptz NOT NULL DEFAULT now()
);
INSERT INTO loja_config DEFAULT VALUES ON CONFLICT DO NOTHING;
