import { pool } from "./db";
import { TAXA_ENTREGA } from "./config";

export type Horario = { dia: number; aberto: boolean; abre: string; fecha: string };
export type Loja = {
  nome: string; endereco: string | null; telefone: string | null; cnpj: string | null;
  horarios: Horario[]; aceitando_pedidos: boolean; taxa_entrega: number;
};

const TZ = "America/Sao_Paulo"; // fuso da loja

// Sem a migration (ou sem linha), a loja funciona 24h para não bloquear pedidos por engano
const PADRAO: Loja = {
  nome: "Minha Hamburgueria", endereco: null, telefone: null, cnpj: null,
  horarios: [0, 1, 2, 3, 4, 5, 6].map((dia) => ({ dia, aberto: true, abre: "00:00", fecha: "00:00" })),
  aceitando_pedidos: true, taxa_entrega: TAXA_ENTREGA,
};

export async function lerLoja(): Promise<Loja> {
  try {
    const r = await pool.query(
      "SELECT nome, endereco, telefone, cnpj, horarios, aceitando_pedidos, taxa_entrega FROM loja_config WHERE id");
    return r.rows[0] ?? PADRAO;
  } catch (e) {
    console.error("loja_config indisponível (rodou db/migration_003_loja.sql?)", e);
    return PADRAO;
  }
}

function agoraNaLoja(d: Date) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)!.value;
  return {
    dia: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")),
    min: parseInt(get("hour"), 10) * 60 + parseInt(get("minute"), 10),
  };
}
const paraMin = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };

// Aberto agora? Considera expediente que passa da meia-noite (ex.: 18:00 às 02:00).
// "abre" igual a "fecha" = 24 horas.
export function estaAberto(horarios: Horario[], d = new Date()) {
  const { dia, min } = agoraNaLoja(d);
  const hoje = horarios.find((x) => x.dia === dia);
  const ontem = horarios.find((x) => x.dia === (dia + 6) % 7);
  if (hoje?.aberto) {
    const a = paraMin(hoje.abre), f = paraMin(hoje.fecha);
    if (a < f ? min >= a && min < f : min >= a) return true;
  }
  if (ontem?.aberto) {
    const a = paraMin(ontem.abre), f = paraMin(ontem.fecha);
    if (f <= a && min < f && f !== a) return true; // madrugada do expediente de ontem
  }
  return false;
}

export function situacao(l: Loja) {
  const aberto = estaAberto(l.horarios);
  return {
    aberto,
    recebendo_online: aberto && l.aceitando_pedidos,
    motivo: !l.aceitando_pedidos ? ("pausado" as const) : !aberto ? ("fora_do_horario" as const) : null,
  };
}
