import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";
const TZ = "America/Sao_Paulo"; // ajuste se a loja estiver em outro fuso

// GET /api/admin/relatorios?dia=2026-11-27 (padrão: hoje)
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("dia");
  const dia = q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : null;
  const D = `COALESCE($1::date, (now() AT TIME ZONE '${TZ}')::date)`;

  const [res, rec, top, tempo] = await Promise.all([
    pool.query(
      `SELECT COUNT(*) FILTER (WHERE status <> 'cancelado')::int AS pedidos,
              COALESCE(SUM(total) FILTER (WHERE status <> 'cancelado'), 0)::int AS faturamento,
              COUNT(*) FILTER (WHERE status = 'cancelado')::int AS cancelados
       FROM pedido WHERE (criado_em AT TIME ZONE '${TZ}')::date = ${D}`, [dia]),
    pool.query(
      `SELECT metodo, COALESCE(SUM(valor), 0)::int AS total FROM pagamento
       WHERE status = 'pago' AND (criado_em AT TIME ZONE '${TZ}')::date = ${D} GROUP BY metodo`, [dia]),
    pool.query(
      `SELECT pr.nome, SUM(i.quantidade)::int AS quantidade, SUM(i.quantidade * i.preco_unitario)::int AS receita
       FROM item_pedido i JOIN pedido p ON p.id = i.pedido_id JOIN produto pr ON pr.id = i.produto_id
       WHERE p.status <> 'cancelado' AND (p.criado_em AT TIME ZONE '${TZ}')::date = ${D}
       GROUP BY pr.id ORDER BY quantidade DESC LIMIT 10`, [dia]),
    pool.query(
      `SELECT ROUND(AVG(EXTRACT(EPOCH FROM (h2.criado_em - h1.criado_em))) / 60)::int AS min
       FROM historico_status h1
       JOIN historico_status h2 ON h2.pedido_id = h1.pedido_id AND h2.status = 'pronto'
       JOIN pedido p ON p.id = h1.pedido_id
       WHERE h1.status = 'novo' AND (p.criado_em AT TIME ZONE '${TZ}')::date = ${D}`, [dia]),
  ]);

  const r = res.rows[0];
  const recebido: Record<string, number> = { dinheiro: 0, cartao: 0, pix: 0 };
  for (const x of rec.rows) recebido[x.metodo] = x.total;
  return Response.json({
    ...r,
    ticket_medio: r.pedidos ? Math.round(r.faturamento / r.pedidos) : 0,
    recebido,
    tempo_medio_min: tempo.rows[0]?.min ?? null, // do pedido "novo" até "pronto"
    top: top.rows,
  });
}
