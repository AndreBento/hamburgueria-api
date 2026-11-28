-- Instala o banco inteiro na ordem certa. Rodar a partir da raiz do projeto:
--   psql "$DATABASE_URL" -f db/install.sql
-- Em banco novo e vazio. (O seed de produtos aborta se já houver produtos.)
\set ON_ERROR_STOP on
\ir schema.sql
\ir migration_002_online.sql
\ir migration_003_loja.sql
\ir seed.sql
\ir seed_usuario.sql
