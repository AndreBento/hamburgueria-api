import { z } from "zod";
import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

// GET /api/admin/cardapio → tudo (inclusive inativos), para edição
export async function GET() {
  const [c, p, o] = await Promise.all([
    pool.query("SELECT id, nome, ordem, ativa FROM categoria ORDER BY ordem, nome"),
    pool.query("SELECT id, categoria_id, nome, descricao, preco, foto_url, ativo, disponivel_hoje FROM produto ORDER BY nome"),
    pool.query("SELECT id, produto_id, nome, preco_extra, obrigatoria, ativa FROM opcao ORDER BY obrigatoria DESC, nome"),
  ]);
  return Response.json({
    categorias: c.rows.map((cat) => ({
      ...cat,
      produtos: p.rows.filter((x) => x.categoria_id === cat.id)
        .map((pr) => ({ ...pr, opcoes: o.rows.filter((x) => x.produto_id === pr.id) })),
    })),
  });
}

const uuid = z.string().uuid();
const Body = z.discriminatedUnion("acao", [
  z.object({
    acao: z.literal("categoria"), id: uuid.optional(),
    nome: z.string().trim().min(1).max(80), ordem: z.number().int().optional(), ativa: z.boolean().default(true),
  }),
  z.object({
    acao: z.literal("produto"), id: uuid.optional(), categoria_id: uuid,
    nome: z.string().trim().min(1).max(120), descricao: z.string().max(500).nullish(),
    preco: z.number().int().min(0), foto_url: z.string().max(500).nullish(),
    ativo: z.boolean().default(true), disponivel_hoje: z.boolean().default(true),
  }),
  z.object({
    acao: z.literal("opcao"), id: uuid.optional(), produto_id: uuid,
    nome: z.string().trim().min(1).max(80), preco_extra: z.number().int().min(0).default(0),
    obrigatoria: z.boolean().default(false), ativa: z.boolean().default(true),
  }),
]);

// POST /api/admin/cardapio: cria ou atualiza (com id = atualiza). Nada é apagado: só desativado,
// para não quebrar pedidos antigos.
export async function POST(req: Request) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ erro: "Dados inválidos" }, { status: 400 });
  const d = b.data;

  try {
    let rows: { id: string }[];
    if (d.acao === "categoria") {
      rows = d.id
        ? (await pool.query(
            "UPDATE categoria SET nome=$2, ordem=COALESCE($3::int, ordem), ativa=$4 WHERE id=$1 RETURNING id",
            [d.id, d.nome, d.ordem ?? null, d.ativa])).rows
        : (await pool.query(
            "INSERT INTO categoria (nome, ordem, ativa) VALUES ($1, COALESCE($2::int, (SELECT COALESCE(MAX(ordem),0)+1 FROM categoria)), $3) RETURNING id",
            [d.nome, d.ordem ?? null, d.ativa])).rows;
    } else if (d.acao === "produto") {
      rows = d.id
        ? (await pool.query(
            "UPDATE produto SET categoria_id=$2, nome=$3, descricao=$4, preco=$5, foto_url=$6, ativo=$7, disponivel_hoje=$8 WHERE id=$1 RETURNING id",
            [d.id, d.categoria_id, d.nome, d.descricao ?? null, d.preco, d.foto_url ?? null, d.ativo, d.disponivel_hoje])).rows
        : (await pool.query(
            "INSERT INTO produto (categoria_id, nome, descricao, preco, foto_url, ativo, disponivel_hoje) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id",
            [d.categoria_id, d.nome, d.descricao ?? null, d.preco, d.foto_url ?? null, d.ativo, d.disponivel_hoje])).rows;
    } else {
      rows = d.id
        ? (await pool.query(
            "UPDATE opcao SET produto_id=$2, nome=$3, preco_extra=$4, obrigatoria=$5, ativa=$6 WHERE id=$1 RETURNING id",
            [d.id, d.produto_id, d.nome, d.preco_extra, d.obrigatoria, d.ativa])).rows
        : (await pool.query(
            "INSERT INTO opcao (produto_id, nome, preco_extra, obrigatoria, ativa) VALUES ($1,$2,$3,$4,$5) RETURNING id",
            [d.produto_id, d.nome, d.preco_extra, d.obrigatoria, d.ativa])).rows;
    }
    if (!rows[0]) return Response.json({ erro: "Registro não encontrado" }, { status: 404 });
    return Response.json({ id: rows[0].id });
  } catch (e) {
    if ((e as { code?: string }).code === "23503")
      return Response.json({ erro: "Categoria ou produto inexistente" }, { status: 400 });
    throw e;
  }
}
