"use client";
import { useState } from "react";

export type Opcao = { id: string; nome: string; preco_extra: number; obrigatoria: boolean };
export type Prod = {
  categoria_id: string; categoria: string; id: string; nome: string;
  descricao: string | null; preco: number; foto_url: string | null; opcoes: Opcao[];
};
export type Linha = { key: string; prod: Prod; quantidade: number; opcoes: Opcao[]; observacao: string };

// Gera um id para a chave de idempotência (crypto.randomUUID só funciona em HTTPS ou localhost)
export const novoId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "id-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);

export const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function ProdutoSheet({ prod, onFechar, onAdd }: {
  prod: Prod; onFechar: () => void; onAdd: (l: Omit<Linha, "key">) => void;
}) {
  // Opções obrigatórias = escolha única (ex.: ponto da carne). As demais = adicionais.
  const obrig = prod.opcoes.filter((o) => o.obrigatoria);
  const extras = prod.opcoes.filter((o) => !o.obrigatoria);
  const [qtd, setQtd] = useState(1);
  const [escolha, setEscolha] = useState("");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [obs, setObs] = useState("");

  const sel = [...obrig.filter((o) => o.id === escolha), ...extras.filter((o) => marcados.includes(o.id))];
  const unit = prod.preco + sel.reduce((s, o) => s + o.preco_extra, 0);
  const falta = obrig.length > 0 && !escolha;

  return (
    <div className="fundo" onClick={onFechar}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <h3>{prod.nome}</h3>
        {prod.descricao && <p className="desc">{prod.descricao}</p>}
        {obrig.length > 0 && (
          <fieldset>
            <legend>Escolha uma opção (obrigatório)</legend>
            {obrig.map((o) => (
              <label key={o.id}>
                <input type="radio" name="obrig" checked={escolha === o.id} onChange={() => setEscolha(o.id)} />
                {o.nome}{o.preco_extra > 0 && <em> + {brl(o.preco_extra)}</em>}
              </label>
            ))}
          </fieldset>
        )}
        {extras.length > 0 && (
          <fieldset>
            <legend>Adicionais</legend>
            {extras.map((o) => (
              <label key={o.id}>
                <input type="checkbox" checked={marcados.includes(o.id)}
                  onChange={(e) => setMarcados((m) => (e.target.checked ? [...m, o.id] : m.filter((x) => x !== o.id)))} />
                {o.nome}{o.preco_extra > 0 && <em> + {brl(o.preco_extra)}</em>}
              </label>
            ))}
          </fieldset>
        )}
        <textarea placeholder="Observação (ex.: sem cebola)" value={obs} maxLength={200}
          onChange={(e) => setObs(e.target.value)} />
        <div className="rodape">
          <div className="qtd">
            <button onClick={() => setQtd((q) => Math.max(1, q - 1))}>−</button>
            <span>{qtd}</span>
            <button onClick={() => setQtd((q) => Math.min(50, q + 1))}>+</button>
          </div>
          <button className="cta" disabled={falta}
            onClick={() => onAdd({ prod, quantidade: qtd, opcoes: sel, observacao: obs })}>
            {falta ? "Escolha uma opção" : `Adicionar · ${brl(unit * qtd)}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// CSS do ProdutoSheet para páginas que não têm o estilo da tela do cliente (ex.: PDV)
export const cssSheet = `
.fundo{position:fixed;inset:0;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;z-index:10}
.sheet{background:#fff;color:#222;width:100%;max-width:560px;max-height:88vh;overflow:auto;border-radius:18px 18px 0 0;padding:18px;box-sizing:border-box}
.sheet h3{margin:0 0 6px}.sheet .desc{color:#777;margin:0 0 10px}
.sheet fieldset{border:1px solid #eadfce;border-radius:10px;margin:10px 0;padding:8px 12px}
.sheet legend{font-size:13px;color:#777;padding:0 6px}
.sheet label{display:flex;gap:8px;align-items:center;padding:7px 0}.sheet label em{font-style:normal;color:#2f7d4f}
.sheet textarea{width:100%;box-sizing:border-box;border:1px solid #ddd;border-radius:10px;padding:10px;font:inherit;margin:8px 0;min-height:60px}
.sheet .rodape{display:flex;gap:12px;align-items:center;margin-top:6px}
.sheet .qtd{display:flex;align-items:center;gap:10px}
.sheet .qtd button{width:36px;height:36px;border-radius:50%;border:1px solid #ccc;background:#fff;font-size:18px;cursor:pointer}
.sheet .cta{flex:1;width:100%;background:#2f7d4f;color:#fff;border:0;border-radius:12px;padding:14px;font:inherit;font-size:16px;font-weight:700;cursor:pointer}
.sheet .cta:disabled{background:#aaa}
`;
