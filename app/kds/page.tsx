"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Item = { nome: string; quantidade: number; observacao: string | null; opcoes: string[] };
type Pedido = {
  id: string; numero: number; canal: string; tipo: string; status: string;
  observacao: string | null; criado_em: string; mesa: number | null; itens: Item[];
  endereco_entrega: string | null; cliente_nome: string | null; cliente_telefone: string | null;
};

const COLUNAS = [
  { status: "novo", titulo: "Novos", acao: "Aceitar", proximo: "aceito" },
  { status: "aceito", titulo: "Aceitos", acao: "Iniciar preparo", proximo: "em_preparo" },
  { status: "em_preparo", titulo: "Em preparo", acao: "Pronto", proximo: "pronto" },
  { status: "pronto", titulo: "Prontos", acao: "Finalizar", proximo: "finalizado" },
];
const ALERTA_MIN = 10;
const ATRASO_MIN = 15;

const origem = (p: Pedido) =>
  p.mesa ? `Mesa ${p.mesa}` : p.tipo === "entrega" ? "Entrega" : p.tipo === "retirada" ? "Retirada" : "Balcão";

export default function KDS() {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [agora, setAgora] = useState(Date.now());
  const [erro, setErro] = useState("");
  const [som, setSom] = useState(false);
  const audio = useRef<AudioContext | null>(null);

  const bip = useCallback(() => {
    const a = audio.current;
    if (!a) return;
    const o = a.createOscillator();
    o.frequency.value = 880;
    o.connect(a.destination);
    o.start();
    o.stop(a.currentTime + 0.25);
  }, []);

  const carregar = useCallback(async () => {
    try {
      const r = await fetch("/api/orders", { cache: "no-store" });
      if (!r.ok) throw new Error();
      setPedidos(await r.json());
      setErro("");
    } catch {
      setErro("Sem conexão com o servidor");
    }
  }, []);

  useEffect(() => {
    carregar();
    const es = new EventSource("/api/stream/orders");
    es.addEventListener("pedido", (e) => {
      carregar();
      try { if (JSON.parse((e as MessageEvent).data).status === "novo") bip(); } catch {}
    });
    const relogio = setInterval(() => setAgora(Date.now()), 15000);
    const reserva = setInterval(carregar, 30000); // garante a fila mesmo se o SSE cair
    return () => { es.close(); clearInterval(relogio); clearInterval(reserva); };
  }, [carregar, bip]);

  async function mudar(id: string, status: string, motivo?: string) {
    const r = await fetch(`/api/orders/${id}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status, motivo }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      alert(typeof j.erro === "string" ? j.erro : "Erro ao atualizar o pedido");
    }
    carregar();
  }

  function cancelar(id: string) {
    const m = prompt("Motivo do cancelamento:");
    if (m && m.trim().length >= 3) mudar(id, "cancelado", m.trim());
  }

  return (
    <main className="kds">
      <style>{css}</style>
      <header>
        <h1>Cozinha</h1>
        <span className="erro">{erro}</span>
        <button onClick={() => { audio.current = new AudioContext(); setSom(true); bip(); }}>
          {som ? "🔔 Som ligado" : "🔕 Ativar som"}
        </button>
      </header>
      <div className="colunas">
        {COLUNAS.map((col) => {
          const lista = pedidos.filter((p) => p.status === col.status);
          return (
            <section key={col.status}>
              <h2>{col.titulo} <b>{lista.length}</b></h2>
              {lista.map((p) => {
                const min = Math.max(0, Math.floor((agora - new Date(p.criado_em).getTime()) / 60000));
                const tempo = col.status === "pronto" ? "" : min >= ATRASO_MIN ? "atrasado" : min >= ALERTA_MIN ? "alerta" : "";
                return (
                  <article key={p.id} className={tempo}>
                    <div className="topo">
                      <strong>#{p.numero}</strong>
                      <span>{origem(p)}</span>
                      <em>{min} min</em>
                    </div>
                    <ul>
                      {p.itens.map((i, k) => (
                        <li key={k}>
                          <b>{i.quantidade}× {i.nome}</b>
                          {i.opcoes.length > 0 && <small>{i.opcoes.join(" · ")}</small>}
                          {i.observacao && <small className="obs">⚠ {i.observacao}</small>}
                        </li>
                      ))}
                    </ul>
                    {p.canal === "online" && (
                      <p className="obs">{p.tipo === "entrega" ? "🛵 Entrega" : "🛍 Retirada"}: {p.cliente_nome} · {p.cliente_telefone}{p.endereco_entrega ? ` · ${p.endereco_entrega}` : ""}</p>
                    )}
                    {p.observacao && <p className="obs">⚠ {p.observacao}</p>}
                    <div className="acoes">
                      <button className="ok" onClick={() => mudar(p.id, col.proximo)}>{col.acao}</button>
                      {col.status !== "pronto" && <button className="x" onClick={() => cancelar(p.id)}>Cancelar</button>}
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
    </main>
  );
}

const css = `
.kds{background:#111;color:#eee;min-height:100vh;padding:12px;font-family:system-ui,sans-serif}
.kds header{display:flex;align-items:center;gap:12px;margin-bottom:12px}
.kds h1{margin:0;font-size:22px;flex:1}
.kds .erro{color:#ff6b6b}
.kds button{border:0;border-radius:8px;padding:10px 14px;font-size:15px;cursor:pointer;background:#333;color:#eee}
.colunas{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;align-items:start}
@media(max-width:900px){.colunas{grid-template-columns:1fr}}
.kds section h2{font-size:16px;margin:0 0 8px;color:#aaa}
.kds section h2 b{background:#333;border-radius:10px;padding:1px 8px;margin-left:6px}
.kds article{background:#1e1e1e;border-left:6px solid #3a7;border-radius:10px;padding:12px;margin-bottom:10px}
.kds article.alerta{border-color:#e9b400}
.kds article.atrasado{border-color:#e5484d;background:#2a1717}
.topo{display:flex;gap:10px;align-items:baseline}
.topo strong{font-size:22px}.topo span{flex:1;color:#bbb}.topo em{font-style:normal;font-weight:700}
.kds ul{list-style:none;padding:0;margin:10px 0}
.kds li{margin-bottom:8px;font-size:17px}
.kds small{display:block;color:#aaa;font-size:14px}
.obs{color:#e9b400!important}
.acoes{display:flex;gap:8px}
.acoes .ok{flex:1;background:#2f9e6b;font-weight:700}
.acoes .x{background:#4a2323}
`;
