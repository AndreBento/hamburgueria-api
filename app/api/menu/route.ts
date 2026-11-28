import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

// GET /api/menu: produtos ativos e disponíveis, com opções
export async function GET() {
  const { rows } = await pool.query(`
    SELECT c.id AS categoria_id, c.nome AS categoria,
           p.id, p.nome, p.descricao, p.preco, p.foto_url,
           COALESCE(json_agg(json_build_object(
             'id', o.id, 'nome', o.nome, 'preco_extra', o.preco_extra, 'obrigatoria', o.obrigatoria
           )) FILTER (WHERE o.id IS NOT NULL), '[]') AS opcoes
    FROM categoria c
    JOIN produto p ON p.categoria_id = c.id AND p.ativo AND p.disponivel_hoje
    LEFT JOIN opcao o ON o.produto_id = p.id AND o.ativa
    WHERE c.ativa
    GROUP BY c.id, p.id
    ORDER BY c.ordem, p.nome`);
  return Response.json(rows);
}
