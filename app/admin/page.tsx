"use client";
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { brl, cssSheet } from "@/app/_components/cardapio";

type OpcaoA = { id?: string; nome: string; preco_extra: number; obrigatoria: boolean; ativa: boolean };
type ProdA = {
  id?: string; categoria_id: string; nome: string; descricao: string | null; preco: number;
  foto_url: string | null; ativo: boolean; disponivel_hoje: boolean; opcoes: OpcaoA[];
};
type CatA = { id: string; nome: string; ordem: number; ativa: boolean; produtos: ProdA[] };
type MesaA = { id: string; numero: number; token_qr: string; ativa: boolean };
type Relatorio = {
  pedidos: number; faturamento: number; cancelados: number; ticket_medio: number;
  recebido: Record<string, number>; tempo_medio_min: number | null;
  top: { nome: string; quantidade: number; receita: number }[];
};

const cents = (s: string) => (s.trim() === "" ? 0 : Math.round(parseFloat(s.replace(",", ".")) * 100));
const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const erroDe = (j: any) => (typeof j?.erro === "string" ? j.erro : "Erro inesperado");
async function chamar(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { ok: r.ok, j: await r.json().catch(() => ({})) };
}

export default function Admin() {
  const [aba, setAba] = useState<"cardapio" | "loja" | "mesas" | "relatorio">("cardapio");
  return (
    <main className="adm">
      <style>{cssSheet + css}</style>
      <header className="no-print"><h1>Admin</h1></header>
      <nav className="no-print">
        {(["cardapio", "loja", "mesas", "relatorio"] as const).map((a) => (
          <button key={a} className={aba === a ? "on" : ""} onClick={() => setAba(a)}>
            {a === "cardapio" ? "Cardápio" : a === "loja" ? "Loja" : a === "mesas" ? "Mesas e QR" : "Relatório"}
          </button>
        ))}
      </nav>
      {aba === "cardapio" && <CardapioAdmin />}
      {aba === "loja" && <LojaAdmin />}
      {aba === "mesas" && <MesasAdmin />}
      {aba === "relatorio" && <RelatorioAdmin />}
    </main>
  );
}

/* ---------------------------- Cardápio ---------------------------- */
function CardapioAdmin() {
  const [cats, setCats] = useState<CatA[]>([]);
  const [edit, setEdit] = useState<ProdA | null>(null);
  const [msg, setMsg] = useState("");

  const carregar = useCallback(async () => {
    const r = await fetch("/api/admin/cardapio", { cache: "no-store" });
    if (r.ok) setCats((await r.json()).categorias);
    else setMsg("Não foi possível carregar o cardápio");
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  async function salvar(corpo: unknown): Promise<string | null> {
    const { ok, j } = await chamar("/api/admin/cardapio", corpo);
    if (!ok) { setMsg(erroDe(j)); return null; }
    setMsg(""); await carregar();
    return j.id as string;
  }
  const corpoProduto = (p: ProdA, mudanca: Partial<ProdA>) => ({
    acao: "produto", id: p.id, categoria_id: p.categoria_id, nome: p.nome, descricao: p.descricao,
    preco: p.preco, foto_url: p.foto_url, ativo: p.ativo, disponivel_hoje: p.disponivel_hoje, ...mudanca,
  });
  const novoProduto = (categoria_id: string): ProdA => ({
    categoria_id, nome: "", descricao: null, preco: 0, foto_url: null, ativo: true, disponivel_hoje: true, opcoes: [],
  });

  return (
    <div>
      {msg && <p className="erro">{msg}</p>}
      <button className="sec" onClick={() => { const n = prompt("Nome da nova categoria:"); if (n?.trim()) salvar({ acao: "categoria", nome: n.trim() }); }}>
        + Categoria
      </button>
      {cats.map((c) => (
        <section key={c.id} className="card">
          <div className="topo">
            <input className="nome" defaultValue={c.nome}
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.nome) salvar({ acao: "categoria", id: c.id, nome: v, ordem: c.ordem, ativa: c.ativa }); }} />
            <label className="chk"><input type="checkbox" checked={c.ativa}
              onChange={() => salvar({ acao: "categoria", id: c.id, nome: c.nome, ordem: c.ordem, ativa: !c.ativa })} /> Ativa</label>
          </div>
          {c.produtos.map((p) => (
            <div key={p.id} className={"linha" + (p.ativo ? "" : " off")}>
              <div className="info"><b>{p.nome}</b><small>{brl(p.preco)} · {p.opcoes.length} opç.</small></div>
              <label className="chk"><input type="checkbox" checked={p.ativo} onChange={() => salvar(corpoProduto(p, { ativo: !p.ativo }))} /> Ativo</label>
              <label className="chk"><input type="checkbox" checked={p.disponivel_hoje} onChange={() => salvar(corpoProduto(p, { disponivel_hoje: !p.disponivel_hoje }))} /> Hoje</label>
              <button className="sec" onClick={() => setEdit(p)}>Editar</button>
            </div>
          ))}
          <button className="sec" onClick={() => setEdit(novoProduto(c.id))}>+ Produto</button>
        </section>
      ))}
      <p className="dica">“Ativo” controla se o produto existe no cardápio. “Hoje” serve para marcar que acabou o estoque do dia.</p>
      {edit && <Editor prod={edit} categorias={cats} onSalvar={salvar} onFechar={() => setEdit(null)} />}
    </div>
  );
}

type OpRow = OpcaoA & { precoStr: string };

function Editor({ prod, categorias, onSalvar, onFechar }: {
  prod: ProdA; categorias: CatA[]; onSalvar: (c: unknown) => Promise<string | null>; onFechar: () => void;
}) {
  const [id, setId] = useState(prod.id);
  const [nome, setNome] = useState(prod.nome);
  const [desc, setDesc] = useState(prod.descricao ?? "");
  const [preco, setPreco] = useState(reais(prod.preco));
  const [foto, setFoto] = useState(prod.foto_url ?? "");
  const [catId, setCatId] = useState(prod.categoria_id);
  const [ativo, setAtivo] = useState(prod.ativo);
  const [hoje, setHoje] = useState(prod.disponivel_hoje);
  const [ops, setOps] = useState<OpRow[]>(prod.opcoes.map((o) => ({ ...o, precoStr: reais(o.preco_extra) })));
  const [erro, setErro] = useState("");

  async function salvarProduto() {
    const v = cents(preco);
    if (!nome.trim() || isNaN(v) || v < 0) return setErro("Informe nome e preço válidos");
    setErro("");
    const novo = await onSalvar({
      acao: "produto", id, categoria_id: catId, nome: nome.trim(), descricao: desc.trim() || null,
      preco: v, foto_url: foto.trim() || null, ativo, disponivel_hoje: hoje,
    });
    if (novo) setId(novo);
  }
  async function salvarOpcao(i: number) {
    const o = ops[i]; const v = cents(o.precoStr);
    if (!id || !o.nome.trim() || isNaN(v) || v < 0) return setErro("Salve o produto e informe nome e preço da opção");
    setErro("");
    const novo = await onSalvar({
      acao: "opcao", id: o.id, produto_id: id, nome: o.nome.trim(), preco_extra: v, obrigatoria: o.obrigatoria, ativa: o.ativa,
    });
    if (novo) setOps((l) => l.map((x, k) => (k === i ? { ...x, id: novo } : x)));
  }
  const mudar = (i: number, p: Partial<OpRow>) => setOps((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x)));

  return (
    <div className="fundo" onClick={onFechar}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h3>{id ? "Editar produto" : "Novo produto"}</h3>
        <label className="campo">Nome<input value={nome} onChange={(e) => setNome(e.target.value)} /></label>
        <label className="campo">Descrição<textarea value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
        <label className="campo">Preço (R$)<input inputMode="decimal" value={preco} onChange={(e) => setPreco(e.target.value)} /></label>
        <label className="campo">Categoria
          <select value={catId} onChange={(e) => setCatId(e.target.value)}>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
        </label>
        <label className="campo">URL da foto (opcional)<input value={foto} onChange={(e) => setFoto(e.target.value)} /></label>
        <div className="chks">
          <label className="chk"><input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} /> Ativo</label>
          <label className="chk"><input type="checkbox" checked={hoje} onChange={(e) => setHoje(e.target.checked)} /> Disponível hoje</label>
        </div>
        {erro && <p className="erro">{erro}</p>}
        <button className="cta" onClick={salvarProduto}>Salvar produto</button>

        <h4>Opções e adicionais</h4>
        {!id && <p className="dica">Salve o produto primeiro para adicionar opções.</p>}
        {ops.map((o, i) => (
          <div key={o.id ?? `n${i}`} className="opcao">
            <input placeholder="Nome (ex.: Bacon extra)" value={o.nome} onChange={(e) => mudar(i, { nome: e.target.value })} />
            <input inputMode="decimal" className="pq" placeholder="+ R$" value={o.precoStr} onChange={(e) => mudar(i, { precoStr: e.target.value })} />
            <label className="chk"><input type="checkbox" checked={o.obrigatoria} onChange={(e) => mudar(i, { obrigatoria: e.target.checked })} /> Escolha obrigatória</label>
            <label className="chk"><input type="checkbox" checked={o.ativa} onChange={(e) => mudar(i, { ativa: e.target.checked })} /> Ativa</label>
            <button className="sec" disabled={!id} onClick={() => salvarOpcao(i)}>Salvar</button>
          </div>
        ))}
        <button className="sec" disabled={!id} onClick={() => setOps((l) => [...l, { nome: "", preco_extra: 0, obrigatoria: false, ativa: true, precoStr: "0,00" }])}>
          + Opção
        </button>
        <p className="dica">Opções com “Escolha obrigatória” aparecem para o cliente como “escolha uma” (ex.: ponto da carne).</p>
      </div>
    </div>
  );
}

/* ---------------------------- Loja ---------------------------- */
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
type Horario = { dia: number; aberto: boolean; abre: string; fecha: string };
type LojaCfg = {
  nome: string; endereco: string; telefone: string; cnpj: string;
  horarios: Horario[]; aceitando_pedidos: boolean; taxa_entrega: number;
};

function LojaAdmin() {
  const [f, setF] = useState<LojaCfg | null>(null);
  const [taxa, setTaxa] = useState("0,00");
  const [msg, setMsg] = useState("");
  const [salvo, setSalvo] = useState(false);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    fetch("/api/admin/loja", { cache: "no-store" }).then((r) => r.json()).then((j) => {
      setF({ ...j, endereco: j.endereco ?? "", telefone: j.telefone ?? "", cnpj: j.cnpj ?? "" });
      setTaxa(reais(j.taxa_entrega));
    }).catch(() => setMsg("Não foi possível carregar as configurações"));
  }, []);

  if (!f) return <p className="dica">{msg || "Carregando…"}</p>;
  const set = (p: Partial<LojaCfg>) => { setSalvo(false); setF({ ...f, ...p }); };
  const hor = (dia: number, p: Partial<Horario>) => set({ horarios: f.horarios.map((h) => (h.dia === dia ? { ...h, ...p } : h)) });
  const ordem = [1, 2, 3, 4, 5, 6, 0]; // semana começando na segunda

  async function salvar() {
    if (!f) return;
    const t = cents(taxa);
    if (!f.nome.trim()) return setMsg("Informe o nome da loja");
    if (isNaN(t) || t < 0) return setMsg("Taxa de entrega inválida");
    setSalvando(true); setMsg("");
    const { ok, j } = await chamar("/api/admin/loja", {
      nome: f.nome.trim(), endereco: f.endereco.trim() || null, telefone: f.telefone.trim() || null,
      cnpj: f.cnpj.trim() || null, horarios: f.horarios, aceitando_pedidos: f.aceitando_pedidos, taxa_entrega: t,
    });
    setSalvando(false);
    if (!ok) return setMsg(erroDe(j));
    setSalvo(true);
  }

  return (
    <div>
      <section className="card">
        <h4>Dados da loja</h4>
        <label className="campo">Nome da loja<input value={f.nome} onChange={(e) => set({ nome: e.target.value })} /></label>
        <label className="campo">Endereço<input value={f.endereco} placeholder="Rua, número, bairro, cidade" onChange={(e) => set({ endereco: e.target.value })} /></label>
        <label className="campo">Telefone / WhatsApp<input inputMode="tel" value={f.telefone} placeholder="(00) 00000-0000" onChange={(e) => set({ telefone: e.target.value })} /></label>
        <label className="campo">CNPJ (opcional, aparece nos termos)<input value={f.cnpj} onChange={(e) => set({ cnpj: e.target.value })} /></label>
      </section>

      <section className="card">
        <h4>Horário de atendimento</h4>
        {ordem.map((d) => {
          const h = f.horarios.find((x) => x.dia === d)!;
          return (
            <div key={d} className={"hora" + (h.aberto ? "" : " off")}>
              <label className="chk"><input type="checkbox" checked={h.aberto} onChange={(e) => hor(d, { aberto: e.target.checked })} /> {DIAS[d]}</label>
              {h.aberto ? (
                <span className="faixa">
                  <input type="time" value={h.abre} onChange={(e) => hor(d, { abre: e.target.value })} />
                  <span>às</span>
                  <input type="time" value={h.fecha} onChange={(e) => hor(d, { fecha: e.target.value })} />
                </span>
              ) : <span className="dica">Fechado</span>}
            </div>
          );
        })}
        <button className="sec" onClick={() => {
          const seg = f.horarios.find((x) => x.dia === 1)!;
          set({ horarios: f.horarios.map((h) => ({ ...h, aberto: seg.aberto, abre: seg.abre, fecha: seg.fecha })) });
        }}>Repetir a segunda em todos os dias</button>
        <p className="dica">Se fechar depois da meia-noite (ex.: 18:00 às 02:00), o expediente continua na madrugada do dia seguinte. “Das 00:00 às 00:00” significa 24 horas. O horário vale para <b>pedidos online</b>; mesas e PDV não são bloqueados.</p>
      </section>

      <section className="card">
        <h4>Pedidos online</h4>
        <label className="chk"><input type="checkbox" checked={f.aceitando_pedidos} onChange={(e) => set({ aceitando_pedidos: e.target.checked })} /> Aceitando pedidos online (desmarque para pausar na hora)</label>
        <label className="campo">Taxa de entrega (R$)<input inputMode="decimal" value={taxa} onChange={(e) => { setSalvo(false); setTaxa(e.target.value); }} /></label>
      </section>

      {msg && <p className="erro">{msg}</p>}
      <button className="cta" disabled={salvando} onClick={salvar}>{salvando ? "Salvando…" : "Salvar configurações"}</button>
      {salvo && <span className="ok"> ✔ Salvo</span>}
    </div>
  );
}

/* ---------------------------- Mesas e QR ---------------------------- */
function MesasAdmin() {
  const [mesas, setMesas] = useState<MesaA[]>([]);
  const [qrs, setQrs] = useState<Record<string, string>>({});
  const [base, setBase] = useState("");
  const [msg, setMsg] = useState("");

  const carregar = useCallback(async () => {
    const r = await fetch("/api/admin/mesas", { cache: "no-store" });
    if (r.ok) setMesas(await r.json());
  }, []);
  useEffect(() => { carregar(); setBase(window.location.origin); }, [carregar]);

  useEffect(() => {
    if (!base) return;
    let vivo = true;
    (async () => {
      const m: Record<string, string> = {};
      for (const x of mesas) m[x.id] = await QRCode.toDataURL(`${base}/mesa/${x.token_qr}`, { margin: 1, width: 240 });
      if (vivo) setQrs(m);
    })();
    return () => { vivo = false; };
  }, [mesas, base]);

  async function agir(corpo: unknown) {
    const { ok, j } = await chamar("/api/admin/mesas", corpo);
    setMsg(ok ? "" : erroDe(j));
    if (ok) carregar();
  }

  return (
    <div>
      <div className="no-print">
        {msg && <p className="erro">{msg}</p>}
        <label className="campo">Endereço do site (vai dentro do QR code)
          <input value={base} onChange={(e) => setBase(e.target.value.replace(/\/$/, ""))} />
        </label>
        <p className="dica">Antes de imprimir, confira se é o endereço público da loja, e não localhost.</p>
        <button className="sec" onClick={() => { const n = parseInt(prompt("Número da nova mesa:") ?? "", 10); if (n > 0) agir({ acao: "criar", numero: n }); }}>+ Mesa</button>
        <button className="cta" onClick={() => window.print()}>Imprimir QR codes das mesas ativas</button>
      </div>
      <div className="grade">
        {mesas.map((m) => (
          <article key={m.id} className={"mesa" + (m.ativa ? "" : " off no-print")}>
            {qrs[m.id] && <img src={qrs[m.id]} alt={`QR da mesa ${m.numero}`} />}
            <b>Mesa {m.numero}</b>
            <small className="no-print">{m.ativa ? "Ativa" : "Desativada"}</small>
            <div className="no-print acoes">
              <button className="sec" onClick={() => agir({ acao: "ativar", id: m.id, ativa: !m.ativa })}>{m.ativa ? "Desativar" : "Ativar"}</button>
              <button className="sec" onClick={() => { if (confirm("O QR impresso desta mesa deixará de funcionar. Continuar?")) agir({ acao: "novo_token", id: m.id }); }}>Novo QR</button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------- Relatório ---------------------------- */
function RelatorioAdmin() {
  const [dia, setDia] = useState("");
  const [rel, setRel] = useState<Relatorio | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    fetch(`/api/admin/relatorios${dia ? `?dia=${dia}` : ""}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { setRel(j); setErro(""); })
      .catch(() => setErro("Não foi possível carregar o relatório"));
  }, [dia]);

  return (
    <div>
      <label className="campo">Dia (vazio = hoje)<input type="date" value={dia} onChange={(e) => setDia(e.target.value)} /></label>
      {erro && <p className="erro">{erro}</p>}
      {rel && (
        <>
          <div className="kpis">
            <div><span>Faturamento</span><b>{brl(rel.faturamento)}</b></div>
            <div><span>Pedidos</span><b>{rel.pedidos}</b></div>
            <div><span>Ticket médio</span><b>{brl(rel.ticket_medio)}</b></div>
            <div><span>Cancelados</span><b>{rel.cancelados}</b></div>
            <div><span>Tempo até ficar pronto</span><b>{rel.tempo_medio_min == null ? "—" : `${rel.tempo_medio_min} min`}</b></div>
          </div>
          <section className="card">
            <h4>Recebido por método</h4>
            <p>Dinheiro {brl(rel.recebido.dinheiro)} · Cartão {brl(rel.recebido.cartao)} · Pix {brl(rel.recebido.pix)}</p>
          </section>
          <section className="card">
            <h4>Mais vendidos</h4>
            {rel.top.length === 0 && <p className="dica">Sem vendas neste dia.</p>}
            {rel.top.map((t) => (
              <div key={t.nome} className="topo"><span>{t.quantidade}× {t.nome}</span><span>{brl(t.receita)}</span></div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}

const css = `
.adm{max-width:780px;margin:0 auto;padding:12px;font-family:system-ui,sans-serif;color:#222;background:#f6f6f4;min-height:100vh}
.adm button{font:inherit;cursor:pointer}.adm h1{margin:0 0 8px}
.adm nav{display:flex;gap:8px;margin-bottom:12px}
.adm nav button{flex:1;padding:12px;border-radius:10px;border:1px solid #ccc;background:#fff}.adm nav .on{background:#222;color:#fff;border-color:#222}
.card{background:#fff;border:1px solid #e3e3df;border-radius:12px;padding:12px;margin:10px 0}
.topo{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px}
.adm input,.adm select,.adm textarea{border:1px solid #ccc;border-radius:8px;padding:9px;font:inherit;box-sizing:border-box;max-width:100%}
.nome{flex:1;font-weight:700;font-size:17px}
.chk{display:flex;gap:4px;align-items:center;font-size:14px;white-space:nowrap;padding:0!important}
.linha{display:flex;gap:10px;align-items:center;padding:8px 0;border-top:1px solid #f0f0ec}.linha.off{opacity:.5}
.linha .info{flex:1;display:flex;flex-direction:column}.linha small{color:#777}
.adm .sec{background:#fff;border:1px solid #bbb;border-radius:8px;padding:8px 12px;margin:4px 6px 4px 0}.adm .sec:disabled{opacity:.4}
.adm .cta{background:#2f7d4f;color:#fff;border:0;border-radius:10px;padding:12px 16px;font-weight:700;margin-top:8px}
.sheet .cta{width:100%}
.erro{color:#c0392b}.dica{font-size:13px;color:#888}
.sheet .campo,.adm .campo{display:block;font-size:14px;color:#555;margin:8px 0}.sheet .campo input,.sheet .campo select,.sheet .campo textarea,.adm .campo input{display:block;width:100%;margin-top:4px}
.chks{display:flex;gap:16px;margin:8px 0}
.opcao{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 0;border-top:1px solid #eee}.opcao input:first-child{flex:1;min-width:140px}.pq{width:80px}
.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px;margin-top:12px}
.mesa{background:#fff;border:1px solid #e3e3df;border-radius:12px;padding:10px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:4px}.mesa img{width:100%;max-width:200px}.mesa.off{opacity:.5}.mesa b{font-size:20px}
.acoes{display:flex;flex-wrap:wrap;justify-content:center}
.kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:8px;margin:12px 0}
.kpis div{background:#fff;border:1px solid #e3e3df;border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:4px}.kpis span{font-size:13px;color:#777}.kpis b{font-size:20px}
.hora{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-top:1px solid #f0f0ec}.hora.off{opacity:.6}
.faixa{display:flex;align-items:center;gap:6px}.faixa input{padding:6px}.ok{color:#2f7d4f;font-weight:700}
@media print{.no-print{display:none!important}.adm{background:#fff;padding:0}.mesa{break-inside:avoid;border:1px solid #000}.grade{grid-template-columns:repeat(3,1fr)}}
`;
