import { z } from "zod";
import { pool, tx } from "@/lib/db";
import { emitPedido } from "@/lib/events";
import { STATUS } from "@/lib/status";
import { lerLoja, situacao } from "@/lib/loja";

export const dynamic = "force-dynamic";

class Erro extends Error {
  constructor(msg: string, public status = 400) { super(msg); }
}

const Body = z.object({
  canal: z.enum(["online", "mesa", "balcao"]),
  tipo: z.enum(["entrega", "retirada", "local"]),
  mesa_token: z.string().optional(),
  cliente_id: z.string().uuid().optional(),
  cliente: z.object({
    nome: z.string().trim().min(2).max(100),
    telefone: z.string().trim().min(8).max(20),
    email: z.string().trim().email().max(120),
    aceite_termos: z.literal(true), // LGPD: aceite explícito
  }).optional(),
  endereco_entrega: z.string().trim().max(300).optional(),
  observacao: z.string().max(500).optional(),
  chave_idempotencia: z.string().min(8).max(100),
  itens: z.array(z.object({
    produto_id: z.string().uuid(),
    quantidade: z.number().int().min(1).max(50),
    observacao: z.string().max(200).optional(),
    opcoes: z.array(z.string().uuid()).default([]),
  })).min(1),
});

// POST /api/orders: cria pedido (preços sempre vêm do banco, nunca do cliente)
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ erro: parsed.error.flatten() }, { status: 400 });
  const b = parsed.data;
  if (b.canal === "online") {
    if (!b.cliente) return Response.json({ erro: "Informe seus dados" }, { status: 400 });
    if (b.tipo === "local") return Response.json({ erro: "Tipo de pedido inválido" }, { status: 400 });
    if (b.tipo === "entrega" && !b.endereco_entrega)
      return Response.json({ erro: "Informe o endereço de entrega" }, { status: 400 });
  }

  // Idempotência: mesma chave devolve o pedido já criado
  const dup = await pool.query(
    "SELECT id, numero, status, token_acesso FROM pedido WHERE chave_idempotencia = $1",
    [b.chave_idempotencia]);
  if (dup.rows[0]) return Response.json(dup.rows[0]);

  // Pedido online só entra com a loja aberta e sem pausa (mesa e balcão não dependem do horário)
  const loja = await lerLoja();
  if (b.canal === "online" && !situacao(loja).recebendo_online)
    return Response.json({ erro: "A loja não está recebendo pedidos online agora" }, { status: 409 });

  try {
    const pedido = await tx(async (c) => {
      let mesaId: string | null = null;
      let comandaId: string | null = null;
      if (b.canal === "mesa") {
        const m = await c.query("SELECT id FROM mesa WHERE token_qr = $1 AND ativa", [b.mesa_token ?? ""]);
        if (!m.rows[0]) throw new Erro("Mesa inválida");
        mesaId = m.rows[0].id;
        // Comanda = conta da mesa: todo pedido da mesa entra na comanda aberta (cria se não houver)
        await c.query("INSERT INTO comanda (mesa_id) VALUES ($1) ON CONFLICT (mesa_id) WHERE status = 'aberta' DO NOTHING", [mesaId]);
        comandaId = (await c.query("SELECT id FROM comanda WHERE mesa_id = $1 AND status = 'aberta'", [mesaId])).rows[0].id;
      }

      // Pedido online: localiza o cliente pelo telefone ou cria um novo (com o aceite de termos)
      let clienteId: string | null = null;
      if (b.canal === "online" && b.cliente) {
        const tel = b.cliente.telefone.replace(/\D/g, "");
        if (tel.length < 10) throw new Erro("Telefone inválido");
        const ex = await c.query("SELECT id FROM cliente WHERE telefone = $1 LIMIT 1", [tel]);
        clienteId = ex.rows[0]?.id ?? null;
        if (clienteId) {
          await c.query(
            "UPDATE cliente SET email = COALESCE(email, $2), aceite_termos_em = COALESCE(aceite_termos_em, now()) WHERE id = $1",
            [clienteId, b.cliente.email]);
        } else {
          clienteId = (await c.query(
            "INSERT INTO cliente (nome, telefone, email, aceite_termos_em) VALUES ($1,$2,$3, now()) RETURNING id",
            [b.cliente.nome, tel, b.cliente.email])).rows[0].id;
        }
      }

      const prods = await c.query(
        "SELECT id, preco FROM produto WHERE id = ANY($1) AND ativo AND disponivel_hoje",
        [[...new Set(b.itens.map((i) => i.produto_id))]]);
      const preco = new Map<string, number>(prods.rows.map((r) => [r.id, r.preco]));

      const ops = await c.query(
        "SELECT id, produto_id, preco_extra FROM opcao WHERE id = ANY($1) AND ativa",
        [b.itens.flatMap((i) => i.opcoes)]);
      const opcao = new Map<string, { produto_id: string; preco_extra: number }>(
        ops.rows.map((r) => [r.id, r]));

      const taxa = b.tipo === "entrega" ? loja.taxa_entrega : 0; // a taxa vem do servidor, nunca do cliente
      let total = taxa;
      const linhas = b.itens.map((i) => {
        const p = preco.get(i.produto_id);
        if (p === undefined) throw new Erro("Produto indisponível");
        const extras = i.opcoes.map((id) => {
          const o = opcao.get(id);
          if (!o || o.produto_id !== i.produto_id) throw new Erro("Opção inválida");
          return { id, preco_extra: o.preco_extra };
        });
        total += i.quantidade * (p + extras.reduce((s, e) => s + e.preco_extra, 0));
        return { ...i, preco_unitario: p, extras };
      });

      const status = b.canal === "online" ? "aguardando_pagamento" : "novo";
      const ped = (await c.query(
        `INSERT INTO pedido (canal, tipo, status, cliente_id, mesa_id, taxa_entrega, total,
                             observacao, chave_idempotencia, comanda_id, endereco_entrega)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING id, numero, status, total, token_acesso`,
        [b.canal, b.tipo, status, clienteId ?? b.cliente_id ?? null, mesaId, taxa, total,
         b.observacao ?? null, b.chave_idempotencia, comandaId,
         b.tipo === "entrega" ? b.endereco_entrega ?? null : null])).rows[0];

      for (const l of linhas) {
        const item = (await c.query(
          `INSERT INTO item_pedido (pedido_id, produto_id, quantidade, preco_unitario, observacao)
           VALUES ($1,$2,$3,$4,$5) RETURNING id`,
          [ped.id, l.produto_id, l.quantidade, l.preco_unitario, l.observacao ?? null])).rows[0];
        for (const e of l.extras) {
          await c.query(
            "INSERT INTO item_opcao (item_pedido_id, opcao_id, preco_extra) VALUES ($1,$2,$3)",
            [item.id, e.id, e.preco_extra]);
        }
      }
      await c.query("INSERT INTO historico_status (pedido_id, status) VALUES ($1,$2)", [ped.id, status]);
      return ped;
    });

    emitPedido({ id: pedido.id, status: pedido.status }); // avisa KDS/PDV
    return Response.json(pedido, { status: 201 });
  } catch (e) {
    if (e instanceof Erro) return Response.json({ erro: e.message }, { status: e.status });
    if ((e as { code?: string }).code === "23514")
      return Response.json({ erro: "Dados inconsistentes (ex.: entrega exige cliente)" }, { status: 400 });
    throw e;
  }
}

// GET /api/orders?status=novo,aceito: fila do KDS / gestão de pedidos
export async function GET(req: Request) {
  const s = new URL(req.url).searchParams.get("status");
  const lista = (s ? s.split(",") : ["novo", "aceito", "em_preparo", "pronto"])
    .filter((x) => (STATUS as readonly string[]).includes(x));

  const { rows } = await pool.query(`
    SELECT p.id, p.numero, p.canal, p.tipo, p.status, p.total, p.observacao, p.criado_em,
           m.numero AS mesa, p.endereco_entrega, cl.nome AS cliente_nome, cl.telefone AS cliente_telefone,
           COALESCE(json_agg(json_build_object(
             'nome', pr.nome, 'quantidade', i.quantidade, 'observacao', i.observacao,
             'opcoes', (SELECT COALESCE(json_agg(op.nome ORDER BY op.nome), '[]')
                        FROM item_opcao io JOIN opcao op ON op.id = io.opcao_id
                        WHERE io.item_pedido_id = i.id)
           )) FILTER (WHERE i.id IS NOT NULL), '[]') AS itens
    FROM pedido p
    LEFT JOIN mesa m ON m.id = p.mesa_id
    LEFT JOIN cliente cl ON cl.id = p.cliente_id
    LEFT JOIN item_pedido i ON i.pedido_id = p.id
    LEFT JOIN produto pr ON pr.id = i.produto_id
    WHERE p.status = ANY($1::status_pedido[])
    GROUP BY p.id, m.numero, cl.id
    ORDER BY p.criado_em`, [lista]);
  return Response.json(rows);
}
