import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

// GET /api/pdv/mesas → mesas ativas (o PDV lança pedido na mesa pelo token)
export async function GET() {
  const { rows } = await pool.query("SELECT id, numero, token_qr FROM mesa WHERE ativa ORDER BY numero");
  return Response.json(rows);
}
