import { z } from "zod";
import { pool } from "@/lib/db";
import { lerLoja } from "@/lib/loja";

export const dynamic = "force-dynamic";

// GET /api/admin/loja → configurações completas
export async function GET() {
  return Response.json(await lerLoja());
}

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const Body = z.object({
  nome: z.string().trim().min(1).max(100),
  endereco: z.string().trim().max(300).nullish(),
  telefone: z.string().trim().max(30).nullish(),
  cnpj: z.string().trim().max(20).nullish(),
  horarios: z.array(z.object({
    dia: z.number().int().min(0).max(6), aberto: z.boolean(), abre: hhmm, fecha: hhmm,
  })).length(7),
  aceitando_pedidos: z.boolean(),
  taxa_entrega: z.number().int().min(0).max(100000), // centavos
}).refine((b) => new Set(b.horarios.map((h) => h.dia)).size === 7, "Informe os 7 dias da semana");

// POST /api/admin/loja → salva (cria a linha única se ainda não existir)
export async function POST(req: Request) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ erro: "Dados inválidos. Confira nome, horários (HH:MM) e taxa." }, { status: 400 });
  const d = b.data;
  const horarios = [...d.horarios].sort((x, y) => x.dia - y.dia);
  try {
    await pool.query(
      `INSERT INTO loja_config (id, nome, endereco, telefone, cnpj, horarios, aceitando_pedidos, taxa_entrega, atualizado_em)
       VALUES (true, $1, $2, $3, $4, $5::jsonb, $6, $7, now())
       ON CONFLICT (id) DO UPDATE SET nome = $1, endereco = $2, telefone = $3, cnpj = $4,
         horarios = $5::jsonb, aceitando_pedidos = $6, taxa_entrega = $7, atualizado_em = now()`,
      [d.nome, d.endereco?.trim() || null, d.telefone?.trim() || null, d.cnpj?.trim() || null,
       JSON.stringify(horarios), d.aceitando_pedidos, d.taxa_entrega]);
  } catch (e) {
    if ((e as { code?: string }).code === "42P01")
      return Response.json({ erro: "Rode primeiro db/migration_003_loja.sql" }, { status: 503 });
    throw e;
  }
  return Response.json(await lerLoja());
}
