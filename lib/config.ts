// Taxa de entrega fixa em centavos (por enquanto). Sempre calculada no servidor.
export const TAXA_ENTREGA = Math.max(0, parseInt(process.env.TAXA_ENTREGA_CENTAVOS ?? "0", 10) || 0);
// Validade do Pix em minutos
export const PIX_EXPIRA_MIN = Math.max(5, parseInt(process.env.PIX_EXPIRA_MIN ?? "30", 10) || 30);
