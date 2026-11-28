"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { Linha, Prod, ProdutoSheet, brl, novoId } from "@/app/_components/cardapio";

type Acomp = { id: string; numero: number; token: string; status: string; total: number };
type Pix = { copia_cola: string; expira_em: string };
type InfoLojaT = {
  nome: string; endereco: string | null; telefone: string | null;
  horarios: { dia: number; aberto: boolean; abre: string; fecha: string }[];
  recebendo_online: boolean; motivo: "pausado" | "fora_do_horario" | null;
};

const ROTULO: Record<string, string> = {
  aguardando_pagamento: "Aguardando o pagamento do Pix", novo: "Pagamento confirmado. Pedido recebido!",
  aceito: "Pedido aceito", em_preparo: "Em preparo 🍔", pronto: "Pronto!", finalizado: "Entregue. Bom apetite!",
  cancelado: "Pedido cancelado",
};
const ROTULO_MESA: Record<string, string> = { ...ROTULO, novo: "Pedido recebido", pronto: "Pronto! Já já chega à sua mesa" };
const FINAIS = ["finalizado", "cancelado"];
const AVISO = { pausado: "Os pedidos online estão pausados no momento.", fora_do_horario: "Estamos fechados no momento." } as const;

export default function Loja({ modo, token }: { modo: "mesa" | "online"; token?: string }) {
  const online = modo === "online";
  const [menu, setMenu] = useState<Prod[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [carrinho, setCarrinho] = useState<Linha[]>([]);
  const [escolhido, setEscolhido] = useState<Prod | null>(null);
  const [verCarrinho, setVerCarrinho] = useState(false);
  const [obsGeral, setObsGeral] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [pedido, setPedido] = useState<Acomp | null>(null);
  const chave = useRef<string | null>(null); // idempotência: 1 chave por tentativa de pedido
  // Só no pedido online
  const [taxa, setTaxa] = useState(0);
  const [tipo, setTipo] = useState<"entrega" | "retirada">("entrega");
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [rua, setRua] = useState("");
  const [numero, setNumero] = useState("");
  const [bairro, setBairro] = useState("");
  const [compl, setCompl] = useState("");
  const [aceite, setAceite] = useState(false);
  const [pix, setPix] = useState<Pix | null>(null);
  const [qrImg, setQrImg] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [agora, setAgora] = useState(Date.now());
  const [info, setInfo] = useState<InfoLojaT | null>(null);

  useEffect(() => {
    fetch("/api/menu").then((r) => r.json()).then(setMenu)
      .catch(() => setErro("Não foi possível carregar o cardápio"))
      .finally(() => setCarregando(false));
    fetch("/api/loja").then((r) => r.json()).then((j) => { setInfo(j); setTaxa(j.taxa_entrega ?? 0); }).catch(() => {});
  }, [online]);

  // Acompanha o status do pedido enviado
  useEffect(() => {
    if (!pedido || FINAIS.includes(pedido.status)) return;
    const t = setInterval(async () => {
      setAgora(Date.now());
      const r = await fetch(`/api/orders/${pedido.id}?token=${pedido.token}`, { cache: "no-store" });
      if (r.ok) { const j = await r.json(); setPedido((p) => (p ? { ...p, status: j.status } : p)); }
    }, 6000);
    return () => clearInterval(t);
  }, [pedido?.id, pedido?.status]);

  useEffect(() => {
    if (!pix) { setQrImg(""); return; }
    QRCode.toDataURL(pix.copia_cola, { margin: 1, width: 240 }).then(setQrImg).catch(() => {});
  }, [pix?.copia_cola]);

  const grupos = useMemo(() => {
    const m = new Map<string, { nome: string; itens: Prod[] }>();
    for (const p of menu) {
      if (!m.has(p.categoria_id)) m.set(p.categoria_id, { nome: p.categoria, itens: [] });
      m.get(p.categoria_id)!.itens.push(p);
    }
    return [...m.values()];
  }, [menu]);

  const totalLinha = (l: Linha) => l.quantidade * (l.prod.preco + l.opcoes.reduce((s, o) => s + o.preco_extra, 0));
  const subtotal = carrinho.reduce((s, l) => s + totalLinha(l), 0);
  const entrega = online && tipo === "entrega" ? taxa : 0;
  const total = subtotal + entrega;
  const qtdTotal = carrinho.reduce((s, l) => s + l.quantidade, 0);

  function mudarQtd(key: string, d: number) {
    setCarrinho((c) => c.map((l) => (l.key === key ? { ...l, quantidade: l.quantidade + d } : l)).filter((l) => l.quantidade > 0));
  }

  function validar(): string {
    if (!online) return "";
    if (nome.trim().length < 2) return "Informe seu nome";
    if (telefone.replace(/\D/g, "").length < 10) return "Informe um telefone com DDD";
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return "Informe um e-mail válido (usado no Pix)";
    if (tipo === "entrega" && (!rua.trim() || !numero.trim() || !bairro.trim())) return "Informe rua, número e bairro";
    if (!aceite) return "É preciso aceitar os termos para continuar";
    return "";
  }

  async function gerarPix(id: string, tk: string) {
    try {
      const r = await fetch("/api/pagamento/pix", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ pedido_id: id, token: tk }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof j.erro === "string" ? j.erro : "Não foi possível gerar o Pix");
      setPix(j); setErro("");
    } catch (e) {
      setErro((e as Error).message);
    }
  }

  async function enviar() {
    const v = validar();
    if (v) return setErro(v);
    setEnviando(true); setErro("");
    chave.current ??= novoId();
    try {
      const r = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          canal: online ? "online" : "mesa",
          tipo: online ? tipo : "local",
          mesa_token: online ? undefined : token,
          cliente: online ? { nome: nome.trim(), telefone: telefone.trim(), email: email.trim(), aceite_termos: true } : undefined,
          endereco_entrega: online && tipo === "entrega"
            ? [`${rua.trim()}, ${numero.trim()}`, compl.trim(), bairro.trim()].filter(Boolean).join(" · ") : undefined,
          chave_idempotencia: chave.current,
          observacao: obsGeral.trim() || undefined,
          itens: carrinho.map((l) => ({
            produto_id: l.prod.id, quantidade: l.quantidade,
            observacao: l.observacao.trim() || undefined, opcoes: l.opcoes.map((o) => o.id),
          })),
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(typeof j.erro === "string" ? j.erro : "Não foi possível enviar o pedido");
      const novo: Acomp = { id: j.id, numero: j.numero, token: j.token_acesso, status: j.status, total: j.total ?? total };
      setPedido(novo); setPix(null);
      setCarrinho([]); setObsGeral(""); setVerCarrinho(false); chave.current = null;
      if (online) await gerarPix(novo.id, novo.token);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  async function copiar() {
    if (!pix) return;
    try { await navigator.clipboard.writeText(pix.copia_cola); setCopiado(true); setTimeout(() => setCopiado(false), 2500); } catch {}
  }

  const rotulos = online ? ROTULO : ROTULO_MESA;
  const aguardando = online && pedido?.status === "aguardando_pagamento";
  const pixExpirado = !!pix && new Date(pix.expira_em).getTime() < agora;

  return (
    <main className="cli">
      <style>{css}</style>
      <header>
        <h1>{info?.nome || (online ? "Faça seu pedido" : "Cardápio")}</h1>
        {online && info && !info.recebendo_online && (
          <p className="aviso">{AVISO[info.motivo ?? "fora_do_horario"]} Você pode ver o cardápio, mas não enviar pedidos agora.</p>
        )}
      </header>

      {pedido && (
        <div className="acomp">
          <b>Pedido #{pedido.numero}</b>
          <span>{rotulos[pedido.status] ?? pedido.status}</span>
          {FINAIS.includes(pedido.status) && <button onClick={() => { setPedido(null); setPix(null); }}>Fechar</button>}
        </div>
      )}

      {aguardando && pedido && (
        <div className="pixbox">
          <h3>Pague com Pix · {brl(pedido.total)}</h3>
          {pix && !pixExpirado ? (
            <>
              {qrImg && <img src={qrImg} alt="QR Code do Pix" />}
              <button className="cta" onClick={copiar}>{copiado ? "Código copiado ✔" : "Copiar código Pix"}</button>
              <p className="msg">No app do seu banco, escolha Pix, “copia e cola” (ou leia o QR). Quando o pagamento for confirmado, o pedido segue automaticamente para a cozinha. Esta tela atualiza sozinha.</p>
            </>
          ) : (
            <>
              <p className="msg">{pix ? "O Pix expirou." : "Ainda não geramos o seu Pix."}</p>
              <button className="cta" onClick={() => gerarPix(pedido.id, pedido.token)}>Gerar {pix ? "novo " : ""}Pix</button>
            </>
          )}
          {erro && <p className="msg erro">{erro}</p>}
        </div>
      )}

      {carregando && <p className="msg">Carregando…</p>}
      {erro && !verCarrinho && !aguardando && <p className="msg erro">{erro}</p>}

      {grupos.map((g) => (
        <section key={g.nome}>
          <h2>{g.nome}</h2>
          {g.itens.map((p) => (
            <button key={p.id} className="prod" onClick={() => setEscolhido(p)}>
              <span className="info">
                <b>{p.nome}</b>
                {p.descricao && <small>{p.descricao}</small>}
                <em>{brl(p.preco)}</em>
              </span>
              {p.foto_url && <img src={p.foto_url} alt="" />}
            </button>
          ))}
        </section>
      ))}

      <InfoLoja info={info} />

      {qtdTotal > 0 && !verCarrinho && !escolhido && (
        <button className="barra" onClick={() => setVerCarrinho(true)}>
          <span>Ver pedido ({qtdTotal})</span><b>{brl(subtotal)}</b>
        </button>
      )}

      {escolhido && (
        <ProdutoSheet
          prod={escolhido}
          onFechar={() => setEscolhido(null)}
          onAdd={(l) => { setCarrinho((c) => [...c, { ...l, key: `${Date.now()}-${Math.random()}` }]); setEscolhido(null); }}
        />
      )}

      {verCarrinho && (
        <div className="fundo" onClick={() => setVerCarrinho(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <h3>Seu pedido</h3>
            {carrinho.map((l) => (
              <div key={l.key} className="linha">
                <div>
                  <b>{l.prod.nome}</b>
                  {l.opcoes.length > 0 && <small>{l.opcoes.map((o) => o.nome).join(" · ")}</small>}
                  {l.observacao && <small>“{l.observacao}”</small>}
                </div>
                <div className="qtd">
                  <button onClick={() => mudarQtd(l.key, -1)}>−</button>
                  <span>{l.quantidade}</span>
                  <button onClick={() => mudarQtd(l.key, 1)}>+</button>
                </div>
                <span className="preco">{brl(totalLinha(l))}</span>
              </div>
            ))}

            {online && (
              <div className="form">
                <div className="seg">
                  <button className={tipo === "entrega" ? "on" : ""} onClick={() => setTipo("entrega")}>Entrega</button>
                  <button className={tipo === "retirada" ? "on" : ""} onClick={() => setTipo("retirada")}>Retirar na loja</button>
                </div>
                <input placeholder="Seu nome" autoComplete="name" value={nome} onChange={(e) => setNome(e.target.value)} />
                <input placeholder="Telefone com DDD" inputMode="tel" autoComplete="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} />
                <input placeholder="E-mail (para o Pix)" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                {tipo === "entrega" && (
                  <>
                    <input placeholder="Rua" autoComplete="address-line1" value={rua} onChange={(e) => setRua(e.target.value)} />
                    <div className="duas">
                      <input placeholder="Número" value={numero} onChange={(e) => setNumero(e.target.value)} />
                      <input placeholder="Bairro" value={bairro} onChange={(e) => setBairro(e.target.value)} />
                    </div>
                    <input placeholder="Complemento (opcional)" value={compl} onChange={(e) => setCompl(e.target.value)} />
                  </>
                )}
              </div>
            )}

            <textarea placeholder="Alguma observação para a cozinha?" value={obsGeral} maxLength={500} onChange={(e) => setObsGeral(e.target.value)} />

            {online && (
              <div className="resumo">
                <div><span>Subtotal</span><span>{brl(subtotal)}</span></div>
                {tipo === "entrega" && <div><span>Entrega</span><span>{brl(taxa)}</span></div>}
                <div className="tot"><span>Total</span><span>{brl(total)}</span></div>
              </div>
            )}
            {online && (
              <label className="aceite">
                <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
                <span>Li e aceito os <a href="/termos" target="_blank" rel="noreferrer">termos de uso e a política de privacidade</a></span>
              </label>
            )}

            {erro && <p className="msg erro">{erro}</p>}
            {online && info && !info.recebendo_online && <p className="msg erro">{AVISO[info.motivo ?? "fora_do_horario"]}</p>}
            <button className="cta" disabled={enviando || carrinho.length === 0 || (online && !!info && !info.recebendo_online)} onClick={enviar}>
              {enviando ? "Enviando…" : online ? `Pagar com Pix · ${brl(total)}` : `Enviar pedido · ${brl(total)}`}
            </button>
            {!online && <p className="msg">O pagamento é feito no caixa, no final.</p>}
          </div>
        </div>
      )}
    </main>
  );
}

const DIAS_CURTOS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function InfoLoja({ info }: { info: InfoLojaT | null }) {
  if (!info) return null;
  return (
    <footer className="info">
      <b>{info.nome}</b>
      {info.endereco && <p>📍 {info.endereco}</p>}
      {info.telefone && <p>📞 <a href={`tel:${info.telefone.replace(/[^\d+]/g, "")}`}>{info.telefone}</a></p>}
      <ul>
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const h = info.horarios.find((x) => x.dia === d);
          return <li key={d}><span>{DIAS_CURTOS[d]}</span><span>{h?.aberto ? `${h.abre}–${h.fecha}` : "Fechado"}</span></li>;
        })}
      </ul>
    </footer>
  );
}

const css = `
.cli{max-width:560px;margin:0 auto;padding:0 14px 90px;font-family:system-ui,sans-serif;color:#222;background:#fffaf3;min-height:100vh}
.cli header{padding:18px 0 6px}.cli h1{margin:0;font-size:26px}
.cli h2{margin:22px 0 8px;font-size:18px;color:#b4440b}
.cli button{font:inherit;cursor:pointer}
.msg{color:#777;font-size:14px;text-align:center}.erro{color:#c0392b}
.acomp{position:sticky;top:0;z-index:5;display:flex;gap:10px;align-items:center;background:#222;color:#fff;border-radius:10px;padding:10px 14px;margin:8px 0}
.acomp span{flex:1}.acomp button{background:#444;color:#fff;border:0;border-radius:6px;padding:4px 10px}
.pixbox{background:#fff;border:2px solid #2f7d4f;border-radius:14px;padding:14px;margin:10px 0;text-align:center}
.pixbox h3{margin:0 0 8px}.pixbox img{width:220px;max-width:100%}
.pixbox .cta,.sheet .cta{margin-top:8px}
.prod{display:flex;gap:12px;width:100%;text-align:left;background:#fff;border:1px solid #eadfce;border-radius:12px;padding:12px;margin-bottom:8px}
.prod .info{flex:1;display:flex;flex-direction:column;gap:3px}.prod small{color:#777}.prod em{font-style:normal;font-weight:700;color:#2f7d4f}
.prod img{width:84px;height:84px;object-fit:cover;border-radius:8px}
.barra{position:fixed;left:14px;right:14px;bottom:14px;max-width:532px;margin:0 auto;display:flex;justify-content:space-between;background:#b4440b;color:#fff;border:0;border-radius:12px;padding:16px;font-size:17px}
.fundo{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;z-index:10}
.sheet{background:#fff;width:100%;max-width:560px;max-height:90vh;overflow:auto;border-radius:18px 18px 0 0;padding:18px;box-sizing:border-box}
.sheet h3{margin:0 0 6px}.desc{color:#777;margin:0 0 10px}
.sheet fieldset{border:1px solid #eadfce;border-radius:10px;margin:10px 0;padding:8px 12px}
.sheet legend{font-size:13px;color:#777;padding:0 6px}
.sheet label{display:flex;gap:8px;align-items:center;padding:7px 0}.sheet label em{font-style:normal;color:#2f7d4f}
.sheet textarea,.form input{width:100%;box-sizing:border-box;border:1px solid #ddd;border-radius:10px;padding:10px;font:inherit;margin:4px 0}
.sheet textarea{min-height:60px;margin:8px 0}
.rodape{display:flex;gap:12px;align-items:center;margin-top:6px}
.qtd{display:flex;align-items:center;gap:10px}.qtd button{width:36px;height:36px;border-radius:50%;border:1px solid #ccc;background:#fff;font-size:18px}
.cta{flex:1;width:100%;background:#2f7d4f;color:#fff;border:0;border-radius:12px;padding:14px;font-size:16px;font-weight:700}
.cta:disabled{background:#aaa}
.linha{display:flex;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid #f0e8da}
.linha>div:first-child{flex:1;display:flex;flex-direction:column}.linha small{color:#777}.preco{min-width:72px;text-align:right}
.form{margin:12px 0 4px}.seg{display:flex;gap:8px;margin-bottom:6px}
.seg button{flex:1;padding:10px;border-radius:10px;border:1px solid #ccc;background:#fff}.seg .on{background:#222;color:#fff;border-color:#222}
.duas{display:grid;grid-template-columns:1fr 2fr;gap:8px}
.resumo{margin:8px 0}.resumo div{display:flex;justify-content:space-between;padding:3px 0;color:#555}.resumo .tot{font-weight:700;color:#222;font-size:18px;border-top:1px solid #eee;margin-top:4px;padding-top:6px}
.aceite{font-size:14px;color:#555}.aceite a{color:#b4440b}
.aviso{background:#fdecea;color:#a12b20;border-radius:10px;padding:10px 12px;margin:6px 0;font-size:14px}
.info{margin-top:28px;padding-top:14px;border-top:1px solid #eadfce;font-size:14px;color:#555}.info p{margin:4px 0}.info a{color:#b4440b}
.info ul{list-style:none;padding:0;margin:8px 0 0;max-width:260px}.info li{display:flex;justify-content:space-between;padding:2px 0}
`;
