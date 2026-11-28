import { z } from "zod";
import { tx } from "@/lib/db";
import { emitPedido } from "@/lib/events";
import { STATUS, Status, podeTransicionar } from "@/lib/status";

export const dynamic = "force-dynamic";

const Body = z.object({ status: z.enum(STATUS), motivo: z.string().min(3).optional() });

// PATCH /api/orders/:id/status: valida a transição e grava o histórico
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ erro: b.error.flatten() }, { status: 400 });
  const { status: para, motivo } = b.data;
  if (para === "cancelado" && !motivo)
    return Response.json({ erro: "Cancelamento exige motivo" }, { status: 400 });

  // TODO: trocar por login/JWT e checar o papel (cozinha, caixa, admin)
  const usuarioId = req.headers.get("x-usuario-id");

  const r = await tx(async (c) => {
    const cur = await c.query("SELECT status FROM pedido WHERE id = $1 FOR UPDATE", [params.id]);
    if (!cur.rows[0]) return { code: 404, body: { erro: "Pedido não encontrado" } };
    const de = cur.rows[0].status as Status;
    if (!podeTransicionar(de, para))
      return { code: 409, body: { erro: `Transição inválida: ${de} → ${para}` } };

    await c.query(
      "UPDATE pedido SET status = $2, motivo_cancelamento = COALESCE($3, motivo_cancelamento) WHERE id = $1",
      [params.id, para, motivo ?? null]);
    await c.query(
      "INSERT INTO historico_status (pedido_id, status, usuario_id) VALUES ($1,$2,$3)",
      [params.id, para, usuarioId]);
    return { code: 200, body: { id: params.id, status: para } };
  });

  if (r.code === 200) emitPedido(r.body);
  return Response.json(r.body, { status: r.code });
}
