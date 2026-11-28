import { lerLoja } from "@/lib/loja";

export const dynamic = "force-dynamic";

// MODELO: revise e adapte este texto com um advogado antes de ir ao ar.
export default async function Termos() {
  const l = await lerLoja();
  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: 20, fontFamily: "system-ui, sans-serif", lineHeight: 1.5 }}>
      <h1>Termos de uso e privacidade</h1>
      <p><b>Modelo para revisão jurídica.</b></p>
      <h2>Quem somos</h2>
      <p>
        {l.nome}{l.cnpj ? `, CNPJ ${l.cnpj}` : ""}{l.endereco ? `, ${l.endereco}` : ""}.
        {l.telefone ? ` Contato: ${l.telefone}.` : " [Informe o contato da loja no painel administrativo.]"}
      </p>
      <h2>Dados que coletamos</h2>
      <p>Nome, telefone, e-mail e, nas entregas, o endereço. Usamos esses dados somente para preparar, entregar e cobrar o seu pedido e para falar com você sobre ele.</p>
      <h2>Pagamento</h2>
      <p>O pagamento via Pix é processado pelo Mercado Pago. Não armazenamos dados de cartão nem de conta bancária.</p>
      <h2>Seus direitos (LGPD)</h2>
      <p>Você pode pedir acesso, correção ou exclusão dos seus dados pelo contato acima. Guardamos os dados pelo tempo necessário para cumprir obrigações legais e fiscais.</p>
      <h2>Pedidos e cancelamentos</h2>
      <p>[Defina prazos, regras de cancelamento, reembolso e área de entrega.]</p>
    </main>
  );
}
