-- Usuário de caixa para testes (o login real ainda não existe). Rodar uma vez:
-- psql -d hamburgueria -f db/seed_usuario.sql
INSERT INTO usuario (nome, email, senha_hash, papel)
VALUES ('Caixa Demo', 'caixa@demo.local', 'sem-login-ainda', 'caixa')
ON CONFLICT (email) DO NOTHING;
