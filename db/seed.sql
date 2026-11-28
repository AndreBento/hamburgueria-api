-- =====================================================================
-- Seed de teste: cardápio, opções e mesas
-- Rodar DEPOIS do schema:  psql -d hamburgueria -f seed_hamburgueria.sql
-- Preços em CENTAVOS. Pode rodar uma vez só (aborta se já houver produtos).
-- =====================================================================
\set ON_ERROR_STOP on

BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM produto) THEN
    RAISE EXCEPTION 'Já existem produtos; seed cancelado para não duplicar.';
  END IF;
END $$;

-- Categorias (reaproveita as que o schema já criou)
INSERT INTO categoria (nome, ordem)
SELECT v.nome, v.ordem
FROM (VALUES ('Hambúrgueres', 1), ('Acompanhamentos', 2), ('Bebidas', 3)) AS v(nome, ordem)
WHERE NOT EXISTS (SELECT 1 FROM categoria c WHERE c.nome = v.nome);

-- Produtos
INSERT INTO produto (categoria_id, nome, descricao, preco)
SELECT c.id, v.nome, v.descricao, v.preco
FROM (VALUES
  ('Hambúrgueres', 'Clássico',      'Blend 160g, queijo prato, alface, tomate e maionese da casa', 2800),
  ('Hambúrgueres', 'Cheddar Bacon', 'Blend 160g, cheddar cremoso, bacon crocante e cebola caramelizada', 3400),
  ('Hambúrgueres', 'Duplo Smash',   'Dois smashes de 90g, queijo prato duplo e molho especial', 3800),
  ('Hambúrgueres', 'Frango Crocante','Filé de frango empanado, alface, tomate e maionese de ervas', 3000),
  ('Hambúrgueres', 'Veggie',        'Hambúrguer de grão-de-bico, rúcula, tomate e molho de mostarda e mel', 3200),
  ('Acompanhamentos', 'Batata Frita',   'Porção média com sal e páprica', 1800),
  ('Acompanhamentos', 'Onion Rings',    'Anéis de cebola empanados, 8 unidades', 2200),
  ('Acompanhamentos', 'Nuggets (6 un.)','Nuggets de frango com molho barbecue', 2000),
  ('Bebidas', 'Refrigerante Lata', '350 ml', 700),
  ('Bebidas', 'Suco Natural',      'Laranja ou limão, 400 ml', 1000),
  ('Bebidas', 'Milkshake',         'Chocolate ou morango, 400 ml', 1800),
  ('Bebidas', 'Água',              '500 ml, com ou sem gás', 500)
) AS v(categoria, nome, descricao, preco)
JOIN categoria c ON c.nome = v.categoria;

-- Adicionais: todos os hambúrgueres
INSERT INTO opcao (produto_id, nome, preco_extra, obrigatoria)
SELECT p.id, o.nome, o.preco_extra, false
FROM produto p
JOIN categoria c ON c.id = p.categoria_id AND c.nome = 'Hambúrgueres'
CROSS JOIN (VALUES
  ('Queijo extra', 300),
  ('Bacon extra',  500),
  ('Ovo',          300)
) AS o(nome, preco_extra);

-- Ponto da carne: só hambúrgueres de carne (obrigatório escolher um)
INSERT INTO opcao (produto_id, nome, preco_extra, obrigatoria)
SELECT p.id, o.nome, 0, true
FROM produto p
CROSS JOIN (VALUES
  ('Ponto: mal passado'), ('Ponto: ao ponto'), ('Ponto: bem passado')
) AS o(nome)
WHERE p.nome IN ('Clássico', 'Cheddar Bacon', 'Duplo Smash');

-- Adicional da batata
INSERT INTO opcao (produto_id, nome, preco_extra)
SELECT id, 'Cheddar e bacon', 600 FROM produto WHERE nome = 'Batata Frita';

-- Mesas 1 a 5 (tokens de DEMONSTRAÇÃO: troque por tokens aleatórios em produção)
INSERT INTO mesa (numero, token_qr)
SELECT n, 'demo-mesa-' || n FROM generate_series(1, 5) AS n
ON CONFLICT DO NOTHING;

COMMIT;
