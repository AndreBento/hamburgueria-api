import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/orders/:id?token=...  → status do pedido para o cliente acompanhar
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  if (!UUID.test(params.id)) return Response.json({ erro: "Pedido não encontrado" }, { status: 404 });
  const { rows } = await pool.query(
    "SELECT numero, status, total FROM pedido WHERE id = $1 AND token_acesso = $2",
    [params.id, token]);
  if (!rows[0]) return Response.json({ erro: "Pedido não encontrado" }, { status: 404 });
  return Response.json(rows[0]);
}
