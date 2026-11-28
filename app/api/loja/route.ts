import { lerLoja, situacao } from "@/lib/loja";

export const dynamic = "force-dynamic";

// GET /api/loja (público): dados que o cliente vê + se está recebendo pedidos online agora
export async function GET() {
  const l = await lerLoja();
  return Response.json({
    nome: l.nome, endereco: l.endereco, telefone: l.telefone, horarios: l.horarios,
    taxa_entrega: l.taxa_entrega, ...situacao(l),
  });
}
