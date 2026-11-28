export const STATUS = [
  "aguardando_pagamento", "novo", "aceito", "em_preparo", "pronto", "finalizado", "cancelado",
] as const;
export type Status = (typeof STATUS)[number];

// Máquina de estados: só estas transições são válidas
const TRANSICOES: Record<Status, Status[]> = {
  aguardando_pagamento: ["novo", "cancelado"],
  novo: ["aceito", "cancelado"],
  aceito: ["em_preparo", "cancelado"],
  em_preparo: ["pronto", "cancelado"],
  pronto: ["finalizado"],
  finalizado: [],
  cancelado: [],
};

export const podeTransicionar = (de: Status, para: Status) => TRANSICOES[de].includes(para);
