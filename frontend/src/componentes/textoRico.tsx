import { Fragment, type ReactNode } from 'react';

/**
 * Formatação dos blocos de texto dos manuais, a partir do texto como a pessoa colou ou digitou:
 *   linha em branco        → novo parágrafo
 *   • - * ▪ ◦ no começo    → lista; Tab (ou 2 espaços) antes do marcador → subitem
 *   linha sozinha que começa com emoji ou "1." / "2)", ou termina em ":" → título do trecho
 *   primeira linha de um parágrafo que começa com emoji (🎉, ❌…) → destaque
 *   **texto** → negrito · [ Botão ] → botão da tela · -> → seta
 */

const MARCADOR = /^([ \t]*)[•\-*▪◦●]\s+(.*)$/;
const EMOJI = /^\p{Extended_Pictographic}/u;
const NUMERADO = /^\d+[.)]\s/;

/** **negrito**, [ Botão ] e -> dentro de uma linha */
export function inline(texto: string): ReactNode {
  return texto.replace(/\s->\s/g, ' → ').split(/(\*\*[^*]+\*\*|\[ [^\]\n]+ \])/g).map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (/^\[ .+ \]$/.test(p)) return <span key={i} className="doc-botao">{p.slice(2, -2)}</span>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

/** Parte de um texto: título do trecho, parágrafo (uma ou mais linhas) ou lista. `T` é o texto ou ele já desenhado. */
export type ParteRica<T = string> =
  | { tipo: 'tit'; conteudo: T }
  | { tipo: 'p'; linhas: T[]; destaque?: boolean; simples?: boolean } // simples: o bloco inteiro é uma linha só
  | { tipo: 'lista'; itens: { nivel: number; conteudo: T }[] };

type Item = { nivel: number; conteudo: ReactNode; filhos: Item[] };

const nivelDe = (recuo: string) => [...recuo].reduce((n, c) => n + (c === '\t' ? 2 : 1), 0) >> 1;

function arvore(itens: { nivel: number; conteudo: ReactNode }[]): Item[] {
  const raiz: Item[] = [];
  const pilha: Item[] = [];
  const base = Math.min(...itens.map(i => i.nivel));
  for (const { nivel, conteudo } of itens) {
    const item: Item = { nivel: nivel - base, conteudo, filhos: [] };
    while (pilha.length && pilha[pilha.length - 1].nivel >= item.nivel) pilha.pop();
    (pilha.length ? pilha[pilha.length - 1].filhos : raiz).push(item);
    pilha.push(item);
  }
  return raiz;
}

const Lista = ({ itens }: { itens: Item[] }) => (
  <ul className="doc-lista">
    {itens.map((it, i) => <li key={i}>{it.conteudo}{it.filhos.length > 0 && <Lista itens={it.filhos} />}</li>)}
  </ul>
);

const ehTitulo = (l: string) => l.length <= 100 && (EMOJI.test(l) || NUMERADO.test(l) || /:$/.test(l));

/** Texto com mais de uma linha vira parágrafos, listas e títulos; texto de uma linha só continua um parágrafo simples. */
export function partesRicas(texto: string): ParteRica[] {
  if (!texto.includes('\n') && !MARCADOR.test(texto)) return [{ tipo: 'p', linhas: [texto], simples: true }];

  const partes: ParteRica[] = [];
  const grupos = texto.split(/\n[ \t]*\n/).map(g => g.split('\n').filter(l => l.trim())).filter(g => g.length);
  for (const grupo of grupos) {
    if (grupo.length === 1 && !MARCADOR.test(grupo[0]) && ehTitulo(grupo[0].trim())) {
      partes.push({ tipo: 'tit', conteudo: grupo[0].trim() });
      continue;
    }
    // dentro do grupo, linhas de lista e de texto podem se alternar
    let atual: ParteRica | null = null;
    for (const l of grupo) {
      const m = MARCADOR.exec(l);
      if (m) {
        if (atual?.tipo !== 'lista') partes.push(atual = { tipo: 'lista', itens: [] });
        atual.itens.push({ nivel: nivelDe(m[1]), conteudo: m[2].trim() });
      } else {
        if (atual?.tipo !== 'p') partes.push(atual = { tipo: 'p', linhas: [], destaque: EMOJI.test(l.trim()) });
        atual.linhas.push(l.trim());
      }
    }
  }
  return partes;
}

/** Desenha as partes: o bloco inteiro ou só o pedaço dele que coube num slide. */
export function desenharPartes(partes: ParteRica<ReactNode>[], classe: string): ReactNode {
  const [primeira] = partes;
  if (partes.length === 1 && primeira.tipo === 'p' && primeira.simples) return <p className={classe}>{primeira.linhas[0]}</p>;
  return (
    <div className={`${classe} doc-rico`}>
      {partes.map((p, i) => {
        if (p.tipo === 'tit') return <p key={i} className="doc-rico-tit">{p.conteudo}</p>;
        if (p.tipo === 'lista') return <Lista key={i} itens={arvore(p.itens)} />;
        const [linha, ...resto] = p.linhas;
        return (
          <p key={i} className="doc-rico-p">
            {p.destaque ? <strong>{linha}</strong> : linha}
            {resto.map((l, j) => <Fragment key={j}><br />{l}</Fragment>)}
          </p>
        );
      })}
    </div>
  );
}

export function blocoRico(texto: string, classe: string): ReactNode {
  return desenharPartes(partesRicas(texto).map((p): ParteRica<ReactNode> =>
    p.tipo === 'tit' ? { ...p, conteudo: inline(p.conteudo) }
      : p.tipo === 'lista' ? { ...p, itens: p.itens.map(it => ({ ...it, conteudo: inline(it.conteudo) })) }
      : { ...p, linhas: p.linhas.map(inline) }), classe);
}
