"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linha, Prod, ProdutoSheet, brl, cssSheet, novoId } from "@/app/_components/cardapio";

type Caixa = {
  id: string; valor_inicial: number; fechado_em: string | null; valor_contado: number | null;
  por_metodo: Record<string, number>; dinheiro_esperado: number; diferenca: number | null;
};
type PedidoConta = { id: string; numero: number; status: string; total: number; itens: { nome: string; quantidade: number }[] };
type Conta = { chave: string; titulo: string; comanda_id?: string; pedido_id?: string; total: number; pago: number; pedidos: PedidoConta[] };
type Mesa = { id: string; numero: number; token_qr: string };

const METODOS = [{ id: "dinheiro", nome: "Dinheiro" }, { id: "cartao", nome: "Cartão" }, { id: "pix", nome: "Pix" }];
const cents = (s: string) => Math.round(parseFloat(s.replace(",", ".")) * 100);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const erroDe = (j: any) => (typeof j?.erro === "string" ? j.erro : "Erro inesperado");

async function chamar(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: r.ok, j: await r.json().catch(() => ({})) };
}

export default function PDV() {
  const [caixa, setCaixa] = useState<Caixa | null>(null);
  const [fechado, setFechado] = useState<Caixa | null>(null);
  const [contas, setContas] = useState<Conta[]>([]);
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [menu, setMenu] = useState<Prod[]>([]);
  const [aba, setAba] = useState<"contas" | "novo">("contas");
  const [msg, setMsg] = useState("");
  const [inicial, setInicial] = useState("");
  const [receber, setReceber] = useState<Conta | null>(null);
  const [destino, setDestino] = useState("balcao");
  const [carrinho, setCarrinho] = useState<Linha[]>([]);
  const [escolhido, setEscolhido] = useState<Prod | null>(null);
  const [enviando, setEnviando] = useState(false);
  const chave = useRef<string | null>(null);

  const carregar = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([
        fetch("/api/pdv/caixa", { cache: "no-store" }).then((r) => r.json()),
        fetch("/api/pdv/contas", { cache: "no-store" }).then((r) => r.json()),
      ]);
      setCaixa(a.caixa);
      setContas([
        ...b.mesas.map((c: { id: string; mesa: number; total: number; pago: number; pedidos: PedidoConta[] }) =>
          ({ chave: "c" + c.id, titulo: `Mesa ${c.mesa}`, comanda_id: c.id, total: c.total, pago: c.pago, pedidos: c.pedidos })),
        ...b.balcao.map((p: PedidoConta & { pago: number }) =>
          ({ chave: "p" + p.id, titulo: `Balcão #${p.numero}`, pedido_id: p.id, total: p.total, pago: p.pago, pedidos: [p] })),
      ]);
    } catch {
      setMsg("Sem conexão com o servidor");
    }
  }, []);

  useEffect(() => {
    carregar();
    fetch("/api/pdv/mesas").then((r) => r.json()).then(setMesas).catch(() => {});
    fetch("/api/menu").then((r) => r.json()).then(setMenu).catch(() => {});
    const es = new EventSource("/api/stream/orders");
    es.addEventListener("pedido", () => carregar());
    const t = setInterval(carregar, 15000);
    return () => { es.close(); clearInterval(t); };
  }, [carregar]);

  async function abrirCaixa() {
    const v = inicial.trim() === "" ? 0 : cents(inicial);
    if (isNaN(v) || v < 0) return setMsg("Valor inicial inválido");
    const { ok, j } = await chamar("/api/pdv/caixa", { acao: "abrir", valor_inicial: v });
    if (!ok) return setMsg(erroDe(j));
    setMsg(""); setFechado(null); setInicial(""); carregar();
  }

  async function fecharCaixa() {
    const s = prompt("Dinheiro contado na gaveta (R$):");
    if (s === null) return;
    const v = cents(s);
    if (isNaN(v) || v < 0) return setMsg("Valor inválido");
    const { ok, j } = await chamar("/api/pdv/caixa", { acao: "fechar", valor_contado: v });
    if (!ok) return setMsg(erroDe(j));
    setMsg(""); setFechado(j.caixa); carregar();
  }

  async function lancar() {
    setEnviando(true); setMsg("");
    chave.current ??= novoId();
    const mesa = mesas.find((m) => m.token_qr === destino);
    const { ok, j } = await chamar("/api/orders", {
      canal: mesa ? "mesa" : "balcao", tipo: mesa ? "local" : "retirada", mesa_token: mesa?.token_qr,
      chave_idempotencia: chave.current,
      itens: carrinho.map((l) => ({
        produto_id: l.prod.id, quantidade: l.quantidade,
        observacao: l.observacao.trim() || undefined, opcoes: l.opcoes.map((o) => o.id),
      })),
    });
    setEnviando(false);
    if (!ok) return setMsg(erroDe(j));
    chave.current = null; setCarrinho([]); setAba("contas"); carregar();
  }

  const grupos = useMemo(() => {
    const m = new Map<string, { nome: string; itens: Prod[] }>();
    for (const p of menu) {
      if (!m.has(p.categoria_id)) m.set(p.categoria_id, { nome: p.categoria, itens: [] });
      m.get(p.categoria_id)!.itens.push(p);
    }
    return [...m.values()];
  }, [menu]);
  const totalLinha = (l: Linha) => l.quantidade * (l.prod.preco + l.opcoes.reduce((s, o) => s + o.preco_extra, 0));
  const totalCarrinho = carrinho.reduce((s, l) => s + totalLinha(l), 0);

  return (
    <main className="pdv">
      <style>{cssSheet + css}</style>
      <header>
        <h1>PDV</h1>
        {caixa ? (
          <>
            <span className="tag ok">Caixa aberto</span>
            <button onClick={fecharCaixa}>Fechar caixa</button>
          </>
        ) : <span className="tag">Caixa fechado</span>}
      </header>
      {msg && <p className="erro">{msg}</p>}

      {!caixa && (
        <section className="card">
          {fechado && (
            <div className="resumo">
              <h3>Caixa fechado</h3>
              <p>Dinheiro: {brl(fechado.por_metodo.dinheiro)} · Cartão: {brl(fechado.por_metodo.cartao)} · Pix: {brl(fechado.por_metodo.pix)}</p>
              <p>Esperado na gaveta: <b>{brl(fechado.dinheiro_esperado)}</b> · Contado: <b>{brl(fechado.valor_contado ?? 0)}</b></p>
              <p className={(fechado.diferenca ?? 0) === 0 ? "ok" : "erro"}>
                {(fechado.diferenca ?? 0) === 0 ? "Caixa batendo ✔" : `Diferença: ${brl(fechado.diferenca ?? 0)}`}
              </p>
            </div>
          )}
          <h3>Abrir caixa</h3>
          <input inputMode="decimal" placeholder="Troco inicial (R$)" value={inicial} onChange={(e) => setInicial(e.target.value)} />
          <button className="cta" onClick={abrirCaixa}>Abrir caixa</button>
        </section>
      )}

      {caixa && (
        <>
          <nav>
            <button className={aba === "contas" ? "on" : ""} onClick={() => setAba("contas")}>Contas ({contas.length})</button>
            <button className={aba === "novo" ? "on" : ""} onClick={() => setAba("novo")}>Novo pedido</button>
          </nav>

          {aba === "contas" && (
            <div className="lista">
              {contas.length === 0 && <p className="vazio">Nenhuma conta aberta.</p>}
              {contas.map((c) => {
                const rest = c.total - c.pago;
                return (
                  <article key={c.chave} className="card">
                    <div className="topo"><b>{c.titulo}</b><span>{brl(c.total)}</span></div>
                    <ul>
                      {c.pedidos.map((p) => (
                        <li key={p.id}>#{p.numero} <em>({p.status.replace("_", " ")})</em>: {p.itens.map((i) => `${i.quantidade}× ${i.nome}`).join(", ")}</li>
                      ))}
                    </ul>
                    <div className="topo">
                      <span>{c.pago > 0 ? `Pago ${brl(c.pago)} · ` : ""}Restante <b>{brl(rest)}</b></span>
                      <button className="cta peq" disabled={rest <= 0} onClick={() => setReceber(c)}>Receber</button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {aba === "novo" && (
            <div>
              <label className="dest">Destino:
                <select value={destino} onChange={(e) => setDestino(e.target.value)}>
                  <option value="balcao">Balcão (retirada)</option>
                  {mesas.map((m) => <option key={m.id} value={m.token_qr}>Mesa {m.numero}</option>)}
                </select>
              </label>
              {grupos.map((g) => (
                <section key={g.nome}>
                  <h2>{g.nome}</h2>
                  <div className="grade">
                    {g.itens.map((p) => (
                      <button key={p.id} className="tile" onClick={() => setEscolhido(p)}>
                        <b>{p.nome}</b><span>{brl(p.preco)}</span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
              {carrinho.length > 0 && (
                <div className="card carrinho">
                  {carrinho.map((l) => (
                    <div key={l.key} className="topo">
                      <span>{l.quantidade}× {l.prod.nome}{l.opcoes.length > 0 && <small> ({l.opcoes.map((o) => o.nome).join(", ")})</small>}</span>
                      <span>{brl(totalLinha(l))} <button className="x" onClick={() => setCarrinho((c) => c.filter((x) => x.key !== l.key))}>✕</button></span>
                    </div>
                  ))}
                  <button className="cta" disabled={enviando} onClick={lancar}>
                    {enviando ? "Enviando…" : `Lançar pedido · ${brl(totalCarrinho)}`}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {escolhido && (
        <ProdutoSheet prod={escolhido} onFechar={() => setEscolhido(null)}
          onAdd={(l) => { setCarrinho((c) => [...c, { ...l, key: `${Date.now()}-${Math.random()}` }]); setEscolhido(null); }} />
      )}
      {receber && <Receber conta={receber} onFechar={() => setReceber(null)} onPago={() => { setReceber(null); carregar(); }} />}
    </main>
  );
}

function Receber({ conta, onFechar, onPago }: { conta: Conta; onFechar: () => void; onPago: () => void }) {
  const restante = conta.total - conta.pago;
  const [metodo, setMetodo] = useState("dinheiro");
  const [valor, setValor] = useState((restante / 100).toFixed(2).replace(".", ","));
  const [recebido, setRecebido] = useState("");
  const [erro, setErro] = useState("");
  const [env, setEnv] = useState(false);
  const v = cents(valor);
  const rec = cents(recebido);
  const valido = !isNaN(v) && v > 0 && v <= restante;
  const troco = metodo === "dinheiro" && valido && !isNaN(rec) && rec > v ? rec - v : 0;

  async function pagar() {
    setEnv(true); setErro("");
    const { ok, j } = await chamar("/api/pdv/pagar", {
      comanda_id: conta.comanda_id, pedido_id: conta.pedido_id, metodo, valor: v,
    });
    setEnv(false);
    if (!ok) return setErro(erroDe(j));
    onPago();
  }

  return (
    <div className="fundo" onClick={onFechar}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h3>Receber · {conta.titulo}</h3>
        <p>Restante: <b>{brl(restante)}</b></p>
        <div className="metodos">
          {METODOS.map((m) => (
            <button key={m.id} className={metodo === m.id ? "on" : ""} onClick={() => setMetodo(m.id)}>{m.nome}</button>
          ))}
        </div>
        <label className="campo">Valor a receber (R$)
          <input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <p className="dica">Para dividir a conta, receba um valor menor agora e o resto depois.</p>
        {metodo === "dinheiro" && (
          <label className="campo">Dinheiro recebido (R$)
            <input inputMode="decimal" value={recebido} onChange={(e) => setRecebido(e.target.value)} />
          </label>
        )}
        {troco > 0 && <p className="troco">Troco: {brl(troco)}</p>}
        {metodo !== "dinheiro" && <p className="dica">Confirme que o pagamento foi aprovado na maquininha ou no app do banco.</p>}
        {erro && <p className="erro">{erro}</p>}
        <button className="cta" disabled={!valido || env} onClick={pagar}>
          {env ? "Registrando…" : `Confirmar ${valido ? brl(v) : ""}`}
        </button>
      </div>
    </div>
  );
}

const css = `
.pdv{max-width:760px;margin:0 auto;padding:12px;font-family:system-ui,sans-serif;color:#222;background:#f6f6f4;min-height:100vh}
.pdv button{font:inherit;cursor:pointer}
.pdv header{display:flex;align-items:center;gap:10px;margin-bottom:10px}.pdv h1{margin:0;flex:1}
.pdv header button{background:#444;color:#fff;border:0;border-radius:8px;padding:8px 12px}
.tag{background:#ddd;border-radius:10px;padding:3px 10px;font-size:13px}.tag.ok,.ok{color:#2f7d4f}.tag.ok{background:#dff3e7}
.erro{color:#c0392b}
.card{background:#fff;border:1px solid #e3e3df;border-radius:12px;padding:12px;margin-bottom:10px}
.card input,.sheet input[inputmode]{width:100%;box-sizing:border-box;border:1px solid #ccc;border-radius:8px;padding:10px;font:inherit;margin:6px 0 10px}
.pdv nav{display:flex;gap:8px;margin-bottom:10px}
.pdv nav button{flex:1;padding:12px;border-radius:10px;border:1px solid #ccc;background:#fff}.pdv nav .on{background:#222;color:#fff;border-color:#222}
.topo{display:flex;justify-content:space-between;align-items:center;gap:10px}
.card ul{margin:8px 0;padding-left:18px;color:#555;font-size:14px}.card li em{color:#999;font-style:normal}
.pdv .cta{background:#2f7d4f;color:#fff;border:0;border-radius:10px;padding:12px 16px;font-weight:700;width:100%}
.pdv .cta.peq{width:auto}.pdv .cta:disabled{background:#aaa}
.vazio{text-align:center;color:#888}
.dest{display:block;margin-bottom:8px}.dest select{margin-left:8px;padding:8px;border-radius:8px}
.pdv h2{font-size:16px;margin:14px 0 6px;color:#b4440b}
.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.tile{background:#fff;border:1px solid #e3e3df;border-radius:10px;padding:12px;text-align:left;display:flex;flex-direction:column;gap:4px}.tile span{color:#2f7d4f;font-weight:700}
.carrinho{position:sticky;bottom:8px;box-shadow:0 4px 18px rgba(0,0,0,.15)}.carrinho small{color:#777}
.x{background:none;border:0;color:#c0392b}
.metodos{display:flex;gap:8px;margin:8px 0}.metodos button{flex:1;padding:12px;border-radius:10px;border:1px solid #ccc;background:#fff}.metodos .on{background:#222;color:#fff}
.campo{display:block;font-size:14px;color:#555}.dica{font-size:13px;color:#888;margin:2px 0 8px}.troco{font-size:20px;font-weight:700;color:#b4440b}
.resumo{background:#f1f7f3;border-radius:10px;padding:10px;margin-bottom:12px}.resumo p{margin:4px 0}
`;
