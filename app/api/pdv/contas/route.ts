import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

const ITENS = `COALESCE((SELECT json_agg(json_build_object('nome', pr.nome, 'quantidade', i.quantidade))
                         FROM item_pedido i JOIN produto pr ON pr.id = i.produto_id
                         WHERE i.pedido_id = p.id), '[]')`;
const PAGO_PEDIDO = `COALESCE((SELECT SUM(g.valor) FROM pagamento g WHERE g.pedido_id = p.id AND g.status = 'pago'), 0)::int`;

// GET /api/pdv/contas → contas abertas das mesas (comandas) + pedidos de balcão a receber
export async function GET() {
  const comandas = (await pool.query(`
    SELECT c.id, m.numero AS mesa, c.aberta_em,
      COALESCE((SELECT SUM(p.total) FROM pedido p WHERE p.comanda_id = c.id AND p.status <> 'cancelado'), 0)::int AS total,
      COALESCE((SELECT SUM(g.valor) FROM pagamento g JOIN pedido p ON p.id = g.pedido_id
                WHERE p.comanda_id = c.id AND g.status = 'pago'), 0)::int AS pago
    FROM comanda c JOIN mesa m ON m.id = c.mesa_id
    WHERE c.status = 'aberta'
      AND EXISTS (SELECT 1 FROM pedido p WHERE p.comanda_id = c.id AND p.status <> 'cancelado')
    ORDER BY m.numero`)).rows;

  const pedidos = comandas.length
    ? (await pool.query(
        `SELECT p.id, p.numero, p.status, p.total, p.comanda_id, ${ITENS} AS itens
         FROM pedido p WHERE p.comanda_id = ANY($1::uuid[]) AND p.status <> 'cancelado' ORDER BY p.criado_em`,
        [comandas.map((c) => c.id)])).rows
    : [];

  const balcao = (await pool.query(`
    SELECT p.id, p.numero, p.status, p.total, ${PAGO_PEDIDO} AS pago, ${ITENS} AS itens
    FROM pedido p
    WHERE p.canal = 'balcao' AND p.status <> 'cancelado' AND p.total > ${PAGO_PEDIDO}
    ORDER BY p.criado_em`)).rows;

  return Response.json({
    mesas: comandas.map((c) => ({ ...c, pedidos: pedidos.filter((p) => p.comanda_id === c.id) })),
    balcao,
  });
}
