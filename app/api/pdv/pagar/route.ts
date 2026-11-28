import { z } from "zod";
import { tx } from "@/lib/db";

export const dynamic = "force-dynamic";

const Body = z.object({
  comanda_id: z.string().uuid().optional(),
  pedido_id: z.string().uuid().optional(),
  metodo: z.enum(["dinheiro", "cartao", "pix"]),
  valor: z.number().int().min(1), // centavos; pode ser menor que o restante (divisão da conta)
}).refine((b) => !!b.comanda_id !== !!b.pedido_id, "Informe comanda_id ou pedido_id");

class Erro extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}

// POST /api/pdv/pagar: registra pagamento (cartão/Pix já confirmados na maquininha/app do banco)
export async function POST(req: Request) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ erro: "Dados inválidos" }, { status: 400 });
  const { comanda_id, pedido_id, metodo, valor } = b.data;

  try {
    const restante = await tx(async (c) => {
      const cx = await c.query("SELECT id FROM caixa WHERE fechado_em IS NULL ORDER BY aberto_em DESC LIMIT 1");
      if (!cx.rows[0]) throw new Erro("Abra o caixa antes de receber", 409);

      // Pedidos da conta com o quanto falta pagar em cada um (travados contra pagamento duplo)
      const { rows } = await c.query(
        `SELECT p.id, p.total - COALESCE((SELECT SUM(g.valor) FROM pagamento g
                  WHERE g.pedido_id = p.id AND g.status = 'pago'), 0) AS restante
         FROM pedido p
         WHERE (p.comanda_id = $1::uuid OR p.id = $2::uuid) AND p.status <> 'cancelado'
         ORDER BY p.criado_em FOR UPDATE OF p`,
        [comanda_id ?? null, pedido_id ?? null]);

      const faltando = rows.reduce((s, r) => s + Math.max(0, Number(r.restante)), 0);
      if (faltando === 0) throw new Erro("Conta já está paga", 409);
      if (valor > faltando) throw new Erro("Valor maior que o restante da conta");

      // Distribui o valor pelos pedidos, do mais antigo ao mais novo
      let sobra = valor;
      for (const r of rows) {
        const rest = Math.max(0, Number(r.restante));
        const pagar = Math.min(rest, sobra);
        if (pagar <= 0) continue;
        await c.query(
          "INSERT INTO pagamento (pedido_id, caixa_id, metodo, valor, status) VALUES ($1,$2,$3,$4,'pago')",
          [r.id, cx.rows[0].id, metodo, pagar]);
        sobra -= pagar;
      }

      const falta = faltando - valor;
      if (comanda_id && falta === 0)
        await c.query("UPDATE comanda SET status = 'fechada', fechada_em = now() WHERE id = $1", [comanda_id]);
      return falta;
    });
    return Response.json({ restante });
  } catch (e) {
    if (e instanceof Erro) return Response.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
