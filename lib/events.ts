import { EventEmitter } from "events";

// Barramento em memória (1 instância do servidor). Se escalar para várias
// instâncias, trocar por Postgres LISTEN/NOTIFY ou Redis pub/sub.
const g = globalThis as unknown as { bus?: EventEmitter };
export const bus = g.bus ?? (g.bus = new EventEmitter());
bus.setMaxListeners(100);

export const emitPedido = (payload: unknown) => bus.emit("pedido", payload);
