-- Pedido online: e-mail do cliente (Pix), endereço por pedido e dados do Pix.
-- Rodar uma vez: psql -d hamburgueria -f db/migration_002_online.sql
ALTER TABLE cliente   ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE pedido    ADD COLUMN IF NOT EXISTS endereco_entrega text;
ALTER TABLE pagamento ADD COLUMN IF NOT EXISTS pix_copia_cola text;
ALTER TABLE pagamento ADD COLUMN IF NOT EXISTS pix_expira_em timestamptz;
