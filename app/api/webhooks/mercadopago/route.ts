import { tx } from "@/lib/db";
import { emitPedido } from "@/lib/events";
import { assinaturaValida, buscarPagamento } from "@/lib/mercadopago";

export const dynamic = "force-dynamic";

// POST /api/webhooks/mercadopago: configurar no painel do Mercado Pago (evento "Pagamentos")
export async function POST(req: Request) {
  const dataId = new URL(req.url).searchParams.get("data.id");
  if (!assinaturaValida(req.headers.get("x-signature"), req.headers.get("x-request-id"), dataId))
    return new Response("assinatura inválida", { status: 401 });

  const corpo = await req.json().catch(() => null);
  if (corpo?.type !== "payment" || !dataId) return new Response("ok"); // outros eventos: ignora

  // Fonte da verdade: consulta o pagamento no Mercado Pago
  const mp = await buscarPagamento(dataId);

  const confirmado = await tx(async (c) => {
    const pg = (await c.query(
      "SELECT id, pedido_id, valor, status FROM pagamento WHERE id_externo = $1 FOR UPDATE", [mp.id])).rows[0];
    if (!pg) return null; // pagamento que não é nosso

    if (mp.status === "approved") {
      if (mp.valor !== pg.valor) {
        console.error(`Valor divergente no pagamento ${mp.id}: MP=${mp.valor} esperado=${pg.valor}`);
        return null;
      }
      if (pg.status !== "pago") await c.query("UPDATE pagamento SET status = 'pago' WHERE id = $1", [pg.id]);
      // Libera o pedido para a cozinha (idempotente: só se ainda aguardava pagamento)
      const lib = await c.query(
        "UPDATE pedido SET status = 'novo' WHERE id = $1 AND status = 'aguardando_pagamento' RETURNING id", [pg.pedido_id]);
      if (lib.rows[0]) {
        await c.query("INSERT INTO historico_status (pedido_id, status) VALUES ($1, 'novo')", [pg.pedido_id]);
        return pg.pedido_id as string;
      }
      const atual = (await c.query("SELECT status FROM pedido WHERE id = $1", [pg.pedido_id])).rows[0];
      if (atual?.status === "cancelado")
        console.error(`ATENÇÃO: pagamento ${mp.id} aprovado para pedido CANCELADO ${pg.pedido_id}: estornar manualmente`);
    } else if (["cancelled", "expired", "rejected"].includes(mp.status) && pg.status === "pendente") {
      await c.query("UPDATE pagamento SET status = 'falhou' WHERE id = $1", [pg.id]);
    }
    return null;
  });

  if (confirmado) emitPedido({ id: confirmado, status: "novo" }); // avisa KDS/PDV
  return new Response("ok");
}
