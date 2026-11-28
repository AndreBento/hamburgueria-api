import { z } from "zod";
import { pool, tx } from "@/lib/db";

export const dynamic = "force-dynamic";

// Resumo do caixa: total por método e conferência do dinheiro da gaveta
async function resumo(caixaId: string) {
  const c = (await pool.query(
    "SELECT id, aberto_em, fechado_em, valor_inicial, valor_contado FROM caixa WHERE id = $1", [caixaId])).rows[0];
  const pg = await pool.query(
    "SELECT metodo, COALESCE(SUM(valor),0)::int AS total FROM pagamento WHERE caixa_id = $1 AND status = 'pago' GROUP BY metodo",
    [caixaId]);
  const por: Record<string, number> = { dinheiro: 0, cartao: 0, pix: 0 };
  for (const r of pg.rows) por[r.metodo] = r.total;
  const esperado = c.valor_inicial + por.dinheiro;
  return {
    ...c, por_metodo: por, dinheiro_esperado: esperado,
    diferenca: c.valor_contado == null ? null : c.valor_contado - esperado,
  };
}

// GET /api/pdv/caixa → caixa aberto (ou null)
export async function GET() {
  const r = await pool.query("SELECT id FROM caixa WHERE fechado_em IS NULL ORDER BY aberto_em DESC LIMIT 1");
  return Response.json({ caixa: r.rows[0] ? await resumo(r.rows[0].id) : null });
}

const Body = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("abrir"), valor_inicial: z.number().int().min(0) }),
  z.object({ acao: z.literal("fechar"), valor_contado: z.number().int().min(0) }),
]);

// POST /api/pdv/caixa  {acao:"abrir", valor_inicial} | {acao:"fechar", valor_contado} (centavos)
export async function POST(req: Request) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ erro: "Dados inválidos" }, { status: 400 });

  if (b.data.acao === "abrir") {
    const aberto = await pool.query("SELECT 1 FROM caixa WHERE fechado_em IS NULL LIMIT 1");
    if (aberto.rows[0]) return Response.json({ erro: "Já existe um caixa aberto" }, { status: 409 });
    // TODO: usar o usuário logado quando houver login
    const u = await pool.query(
      "SELECT id FROM usuario WHERE ativo AND papel IN ('caixa','admin') ORDER BY criado_em LIMIT 1");
    if (!u.rows[0])
      return Response.json({ erro: "Cadastre um usuário de caixa (db/seed_usuario.sql)" }, { status: 400 });
    const c = await pool.query(
      "INSERT INTO caixa (usuario_id, valor_inicial) VALUES ($1,$2) RETURNING id",
      [u.rows[0].id, b.data.valor_inicial]);
    return Response.json({ caixa: await resumo(c.rows[0].id) }, { status: 201 });
  }

  const contado = b.data.valor_contado;
  const id = await tx(async (c) => {
    const r = await c.query("SELECT id FROM caixa WHERE fechado_em IS NULL ORDER BY aberto_em DESC LIMIT 1 FOR UPDATE");
    if (!r.rows[0]) return null;
    await c.query("UPDATE caixa SET fechado_em = now(), valor_contado = $2 WHERE id = $1", [r.rows[0].id, contado]);
    return r.rows[0].id as string;
  });
  if (!id) return Response.json({ erro: "Nenhum caixa aberto" }, { status: 409 });
  return Response.json({ caixa: await resumo(id) });
}
