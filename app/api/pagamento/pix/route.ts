import { z } from "zod";
import { tx } from "@/lib/db";
import { PIX_EXPIRA_MIN } from "@/lib/config";
import { criarPix } from "@/lib/mercadopago";

export const dynamic = "force-dynamic";

const Body = z.object({ pedido_id: z.string().uuid(), token: z.string().min(8).max(100) });

class Erro extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}

// POST /api/pagamento/pix → gera (ou reaproveita) o Pix do pedido online
export async function POST(req: Request) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ erro: "Dados inválidos" }, { status: 400 });
  const appUrl = process.env.APP_URL;
  if (!appUrl) return Response.json({ erro: "Pagamento indisponível no momento" }, { status: 503 });

  try {
    const out = await tx(async (c) => {
      // Trava por pedido: clique duplo não gera dois Pix
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [b.data.pedido_id]);

      const ped = (await c.query(
        `SELECT p.id, p.numero, p.status, p.total, p.canal, cl.email, cl.nome
         FROM pedido p LEFT JOIN cliente cl ON cl.id = p.cliente_id
         WHERE p.id = $1 AND p.token_acesso = $2`, [b.data.pedido_id, b.data.token])).rows[0];
      if (!ped) throw new Erro("Pedido não encontrado", 404);
      if (ped.canal !== "online" || ped.status !== "aguardando_pagamento")
        throw new Erro("Este pedido não está aguardando pagamento", 409);
      if (!ped.email) throw new Erro("Pedido sem e-mail do cliente");

      const ativo = (await c.query(
        `SELECT pix_copia_cola, pix_expira_em FROM pagamento
         WHERE pedido_id = $1 AND metodo = 'pix' AND status = 'pendente' AND pix_expira_em > now()
         ORDER BY criado_em DESC LIMIT 1`, [ped.id])).rows[0];
      if (ativo) return { copia_cola: ativo.pix_copia_cola, expira_em: ativo.pix_expira_em };

      const tentativa = Number((await c.query("SELECT COUNT(*) AS n FROM pagamento WHERE pedido_id = $1", [ped.id])).rows[0].n) + 1;
      const expiraEm = new Date(Date.now() + PIX_EXPIRA_MIN * 60000);
      const pix = await criarPix({
        valor: ped.total, descricao: `Pedido #${ped.numero}`, email: ped.email, nome: ped.nome ?? "Cliente",
        referencia: ped.id, chave: `${ped.id}-${tentativa}`, expiraEm,
        notificationUrl: `${appUrl.replace(/\/$/, "")}/api/webhooks/mercadopago`,
      });
      await c.query(
        `INSERT INTO pagamento (pedido_id, metodo, valor, status, id_externo, pix_copia_cola, pix_expira_em)
         VALUES ($1, 'pix', $2, 'pendente', $3, $4, $5)`,
        [ped.id, ped.total, pix.id, pix.copiaCola, expiraEm]);
      return { copia_cola: pix.copiaCola, expira_em: expiraEm.toISOString() };
    });
    return Response.json(out);
  } catch (e) {
    if (e instanceof Erro) return Response.json({ erro: e.message }, { status: e.status });
    console.error("Falha ao gerar Pix:", e);
    return Response.json({ erro: "Não foi possível gerar o Pix agora. Tente novamente." }, { status: 502 });
  }
}
