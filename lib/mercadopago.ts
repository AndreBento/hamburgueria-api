import { createHmac, timingSafeEqual } from "crypto";

// Integração isolada: para trocar de gateway (Asaas, Stripe...), troque só este arquivo.
const BASE = "https://api.mercadopago.com";

function headers(extra: Record<string, string> = {}) {
  const t = process.env.MP_ACCESS_TOKEN;
  if (!t) throw new Error("MP_ACCESS_TOKEN não definido");
  return { Authorization: `Bearer ${t}`, "Content-Type": "application/json", ...extra };
}

export type PixCriado = { id: string; copiaCola: string };

// Cria o pagamento Pix (POST /v1/payments). Valor em centavos.
export async function criarPix(a: {
  valor: number; descricao: string; email: string; nome: string; referencia: string;
  chave: string; expiraEm: Date; notificationUrl: string;
}): Promise<PixCriado> {
  const r = await fetch(`${BASE}/v1/payments`, {
    method: "POST",
    headers: headers({ "X-Idempotency-Key": a.chave }),
    body: JSON.stringify({
      transaction_amount: a.valor / 100,
      description: a.descricao,
      payment_method_id: "pix",
      payer: { email: a.email, first_name: a.nome },
      external_reference: a.referencia,
      date_of_expiration: a.expiraEm.toISOString().replace("Z", "+00:00"),
      notification_url: a.notificationUrl,
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Mercado Pago ${r.status}: ${JSON.stringify(j)}`);
  const qr = j.point_of_interaction?.transaction_data?.qr_code;
  if (!qr) throw new Error("Mercado Pago não devolveu o código Pix");
  return { id: String(j.id), copiaCola: qr };
}

// Consulta o pagamento direto no Mercado Pago (nunca confie só no corpo do webhook)
export async function buscarPagamento(id: string) {
  const r = await fetch(`${BASE}/v1/payments/${encodeURIComponent(id)}`, { headers: headers() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Mercado Pago ${r.status}: ${JSON.stringify(j)}`);
  return { id: String(j.id), status: j.status as string, valor: Math.round(Number(j.transaction_amount) * 100) };
}

// Valida o header x-signature: HMAC-SHA256 de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;"
export function assinaturaValida(xSignature: string | null, xRequestId: string | null, dataId: string | null) {
  const secret = process.env.MP_WEBHOOK_SECRET;
  if (!secret || !xSignature || !xRequestId || !dataId) return false;
  const partes: Record<string, string> = {};
  for (const p of xSignature.split(",")) {
    const [k, v] = p.trim().split("=");
    if (k && v) partes[k] = v;
  }
  if (!partes.ts || !partes.v1) return false;
  const esperado = createHmac("sha256", secret)
    .update(`id:${dataId.toLowerCase()};request-id:${xRequestId};ts:${partes.ts};`)
    .digest("hex");
  const a = Buffer.from(esperado), b = Buffer.from(partes.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}
