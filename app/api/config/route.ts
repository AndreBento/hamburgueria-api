import { lerLoja } from "@/lib/loja";

export const dynamic = "force-dynamic";

// GET /api/config → mantido por compatibilidade; prefira /api/loja
export async function GET() {
  return Response.json({ taxa_entrega: (await lerLoja()).taxa_entrega });
}
