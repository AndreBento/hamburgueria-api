import { randomBytes } from "crypto";
import { z } from "zod";
import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const { rows } = await pool.query("SELECT id, numero, token_qr, ativa FROM mesa ORDER BY numero");
  return Response.json(rows);
}

const Body = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("criar"), numero: z.number().int().min(1).max(999) }),
  z.object({ acao: z.literal("ativar"), id: z.string().uuid(), ativa: z.boolean() }),
  z.object({ acao: z.literal("novo_token"), id: z.string().uuid() }), // invalida o QR impresso antigo
]);

// POST /api/admin/mesas: criar mesa (token aleatório), ativar/desativar, gerar novo token
export async function POST(req: Request) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ erro: "Dados inválidos" }, { status: 400 });
  const d = b.data;
  const token = () => randomBytes(12).toString("base64url");

  try {
    if (d.acao === "criar") {
      const r = await pool.query("INSERT INTO mesa (numero, token_qr) VALUES ($1,$2) RETURNING id", [d.numero, token()]);
      return Response.json({ id: r.rows[0].id }, { status: 201 });
    }
    const r = d.acao === "ativar"
      ? await pool.query("UPDATE mesa SET ativa=$2 WHERE id=$1 RETURNING id", [d.id, d.ativa])
      : await pool.query("UPDATE mesa SET token_qr=$2 WHERE id=$1 RETURNING id", [d.id, token()]);
    if (!r.rows[0]) return Response.json({ erro: "Mesa não encontrada" }, { status: 404 });
    return Response.json({ id: r.rows[0].id });
  } catch (e) {
    if ((e as { code?: string }).code === "23505")
      return Response.json({ erro: "Já existe uma mesa com esse número" }, { status: 409 });
    throw e;
  }
}
