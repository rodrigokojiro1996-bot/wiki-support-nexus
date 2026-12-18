import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { api } from '../api';
import Documento from './Documento';
import type { Manual, MenuFicha, ParteTrecho, Relacao, TrechoManual } from '../tipos';

const DESTAQUE = 'nexus-trecho';

type Props = {
  manuais: MenuFicha['manuais']; tabela: string; relacoes: Relacao[];
  onFicha: () => void; // alterna para a ficha técnica da tabela
};
// trecho selecionado no manual: uma parte por bloco que a seleção pega (rect: onde está, para a pergunta abrir junto)
type Selecao = { partes: ParteTrecho[]; texto: string; rect: DOMRect } | { erro: string };

/** Nós de texto do manual dentro de `el`, sem o que o layout acrescenta (número do passo, "Atenção."…). */
function textosDe(el: Element): Text[] {
  const nos: Text[] = [];
  const andar = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = andar.nextNode(); n; n = andar.nextNode()) if (!n.parentElement?.closest('[data-fora]')) nos.push(n as Text);
  return nos;
}

/**
 * Divide a seleção pelos blocos do manual (passos, parágrafos, observações...): cada bloco que ela toca vira uma parte
 * com o pedaço selecionado dele. Texto fora dos blocos (títulos de seção, capa) não entra. Um bloco longo pode estar
 * em mais de um slide: os pedaços dele voltam a ser um texto só.
 */
function partesDaSelecao(selecao: Range, raiz: HTMLElement): ParteTrecho[] {
  const partes = new Map<string, ParteTrecho>();
  raiz.querySelectorAll<HTMLElement>('[data-bloco]').forEach(el => {
    if (!selecao.intersectsNode(el)) return;
    let texto = '';
    for (const no of textosDe(el)) {
      if (!selecao.intersectsNode(no)) continue;
      texto += no.data.slice(no === selecao.startContainer ? selecao.startOffset : 0, no === selecao.endContainer ? selecao.endOffset : undefined);
    }
    if (!texto) return;
    const chave = `${el.dataset.secao}|${el.dataset.bloco}`;
    const parte = partes.get(chave);
    if (parte) parte.texto += texto;
    else partes.set(chave, { secao: Number(el.dataset.secao), bloco: Number(el.dataset.bloco), texto });
  });
  return [...partes.values()].map(p => ({ ...p, texto: p.texto.replace(/\s+/g, ' ').trim() })).filter(p => p.texto);
}

const juntar = (partes: { texto: string }[]) => partes.map(p => p.texto).join(' … ');
const onde = (partes: { secao: number }[]) => {
  const s = [...new Set(partes.map(p => p.secao))].sort((a, b) => a - b);
  return s.length === 1 ? `seção ${s[0]}` : `seções ${s[0]} a ${s[s.length - 1]}`;
};

/**
 * Acha `texto` (espaços normalizados) nos elementos, lidos como um texto corrido, e devolve um Range por elemento: o
 * bloco dividido em slides não destaca o que está entre um slide e outro.
 */
function acharTrecho(elementos: HTMLElement[], texto: string): Range[] {
  let corrido = '';
  const origem: { el: HTMLElement; no: Text; i: number }[] = []; // de onde veio cada caractere
  for (const el of elementos) {
    for (const no of textosDe(el)) {
      for (let i = 0; i < no.data.length; i++) {
        const c = /\s/.test(no.data[i]) ? ' ' : no.data[i];
        if (c === ' ' && corrido.endsWith(' ')) continue;
        corrido += c;
        origem.push({ el, no, i });
      }
    }
  }
  const pos = corrido.indexOf(texto);
  if (pos < 0 || !texto) return [];
  const ranges: Range[] = [];
  let dono: HTMLElement | null = null;
  for (const { el, no, i } of origem.slice(pos, pos + texto.length)) {
    if (el !== dono) {
      dono = el;
      ranges.push(document.createRange());
      ranges[ranges.length - 1].setStart(no, i);
    }
    ranges[ranges.length - 1].setEnd(no, i + 1);
  }
  return ranges;
}

/** O trecho salvo no manual de agora: no bloco dele ou, se o bloco mudou de lugar, em qualquer outro. */
function localizar(raiz: HTMLElement, t: { secao: number; bloco: number; texto: string }): Range[] {
  // trechos guardados com o layout anterior podem começar pelo rótulo da observação ("OBS¹: ")
  const semRotulo = t.texto.replace(/^OBS[¹²³⁴-⁹]*: ?/, '');
  for (const texto of new Set([t.texto, semRotulo])) {
    for (const onde of [`[data-secao="${t.secao}"][data-bloco="${t.bloco}"]`, '[data-bloco]']) {
      const r = acharTrecho([...raiz.querySelectorAll<HTMLElement>(onde)], texto);
      if (r.length) return r;
    }
  }
  return [];
}

/** Balão da pergunta: logo abaixo do trecho selecionado (acima, se não couber), sempre dentro da janela. */
function PerguntaTrecho({ rect, children }: { rect: DOMRect; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: rect.left, top: rect.bottom + 10 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    const abaixo = rect.bottom + 10 + h <= window.innerHeight - 8;
    setPos({
      left: Math.max(8, Math.min(rect.left + rect.width / 2 - w / 2, window.innerWidth - w - 8)),
      top: Math.max(8, Math.min(abaixo ? rect.bottom + 10 : rect.top - 10 - h, window.innerHeight - 8 - h)),
    });
  }, [rect]);
  return (
    <div ref={ref} className="mt-pergunta" role="dialog" aria-labelledby="mt-pergunta-titulo" style={pos}>{children}</div>
  );
}

/** Rola só o painel (o primeiro ancestral com rolagem) até deixar `el` no meio; a página e o diagrama não se mexem. */
function centralizarNoPainel(el: HTMLElement | null) {
  let caixa = el?.parentElement ?? null;
  while (caixa && !(/(auto|scroll)/.test(getComputedStyle(caixa).overflowY) && caixa.scrollHeight > caixa.clientHeight)) caixa = caixa.parentElement;
  if (!el || !caixa) return;
  const r = el.getBoundingClientRect(), c = caixa.getBoundingClientRect();
  caixa.scrollTo({ top: caixa.scrollTop + r.top - c.top - (caixa.clientHeight - r.height) / 2, behavior: 'smooth' });
}

const blocoDe = (n: Node | null) => (n instanceof Element ? n : n?.parentElement)?.closest<HTMLElement>('[data-bloco]') ?? null;

/**
 * Manual da tela ao lado do diagrama: a pessoa seleciona o trecho em que a tabela age e valida; os trechos dessa
 * tabela ficam em destaque. Embaixo, os informativos de incidentes das ligações da tabela.
 */
export default function ManualTabela({ manuais, tabela, relacoes, onFicha }: Props) {
  // o manual da tela (processo) primeiro; os chamados frequentes da tela ficam na lista
  const opcoes = useMemo(() => [...manuais].sort((a, b) =>
    (a.tipo === b.tipo ? a.codigo.localeCompare(b.codigo) : a.tipo === 'processo' ? -1 : 1)), [manuais]);
  const [codigo, setCodigo] = useState(opcoes[0]?.codigo ?? '');
  useEffect(() => { if (!opcoes.some(m => m.codigo === codigo)) setCodigo(opcoes[0]?.codigo ?? ''); }, [opcoes, codigo]);
  const [manual, setManual] = useState<Manual | null>(null);
  const [trechos, setTrechos] = useState<TrechoManual[]>([]);
  const [selecao, setSelecao] = useState<Selecao | null>(null);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [perdidos, setPerdidos] = useState<Set<number>>(new Set()); // trechos que o manual editado não tem mais
  // a pergunta só abre quando a pessoa solta o mouse (não pisca enquanto ela ainda está arrastando a seleção)
  const [pressionando, setPressionando] = useState(false);
  const [aviso, setAviso] = useState('');
  const doc = useRef<HTMLDivElement>(null);
  const [paginado, setPaginado] = useState(0); // os slides foram refeitos: o destaque é procurado de novo
  const aoPaginar = useCallback(() => setPaginado(n => n + 1), []);

  useEffect(() => {
    if (!codigo) return;
    setManual(null);
    api.manual(codigo).then(setManual).catch(e => setErro((e as Error).message));
  }, [codigo]);
  // de qual manual/tabela são os trechos carregados: o painel só rola até o destaque quando eles são desta tabela
  const [carregadoPara, setCarregadoPara] = useState('');
  const rolado = useRef('');
  const recarregar = useCallback(() => {
    if (codigo) api.trechos(codigo, tabela).then(t => { setTrechos(t); setCarregadoPara(`${codigo}|${tabela}`); })
      .catch(e => setErro((e as Error).message));
  }, [codigo, tabela]);
  useEffect(() => { setSelecao(null); setErro(''); recarregar(); }, [recarregar]);

  // seleção dentro do manual: pode pegar quantos passos, parágrafos e seções a pessoa quiser
  useEffect(() => {
    const solto = () => setPressionando(false);
    window.addEventListener('pointerup', solto);
    return () => window.removeEventListener('pointerup', solto);
  }, []);
  useEffect(() => {
    const mudou = () => {
      const s = window.getSelection();
      // clicou em outro lugar (seleção vazia): a pergunta fecha; seleção fora do manual não mexe na dele
      if (!s || !s.rangeCount || s.isCollapsed) { setSelecao(null); return; }
      const raiz = doc.current;
      if (!raiz || !(raiz.contains(s.anchorNode) || raiz.contains(s.focusNode))) return;
      if (!s.toString().trim()) { setSelecao(null); return; }
      const range = s.getRangeAt(0);
      const partes = partesDaSelecao(range, raiz);
      if (!partes.length) { setSelecao({ erro: 'Selecione o texto dos passos, parágrafos ou observações do manual.' }); return; }
      setSelecao({ partes, texto: juntar(partes), rect: range.getBoundingClientRect() });
    };
    document.addEventListener('selectionchange', mudou);
    // rolar o painel ou a página: a pergunta acompanha o trecho
    window.addEventListener('scroll', mudou, true);
    window.addEventListener('resize', mudou);
    return () => {
      document.removeEventListener('selectionchange', mudou);
      window.removeEventListener('scroll', mudou, true);
      window.removeEventListener('resize', mudou);
    };
  }, []);

  // destaque dos trechos desta tabela (CSS Custom Highlight: não mexe no HTML do manual)
  useLayoutEffect(() => {
    const raiz = doc.current;
    const destaques = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
    if (!raiz || !manual) return;
    const faltam = new Set<number>();
    const ranges: Range[] = [];
    trechos.forEach(t => {
      const achados = localizar(raiz, t);
      if (achados.length) ranges.push(...achados); else faltam.add(t.id);
    });
    setPerdidos(faltam);
    const Highlight = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
    if (destaques && Highlight) destaques.set(DESTAQUE, new Highlight(...ranges));
    // ao abrir a tabela, o painel vai direto ao primeiro trecho destacado (uma vez; validar outro não faz pular)
    const chave = `${codigo}|${tabela}`;
    if (ranges.length && carregadoPara === chave && manual.codigo === codigo && rolado.current !== chave) {
      rolado.current = chave;
      centralizarNoPainel(blocoDe(ranges[0].startContainer));
    }
    return () => { destaques?.delete(DESTAQUE); };
  }, [manual, trechos, carregadoPara, codigo, tabela, paginado]);

  const validar = async () => {
    if (!selecao || 'erro' in selecao) return;
    setEnviando(true); setErro('');
    try {
      await api.ligarTrecho(codigo, { tabela, partes: selecao.partes });
      window.getSelection()?.removeAllRanges();
      setSelecao(null);
      setAviso(`Trecho validado: fica em destaque sempre que alguém abrir ${tabela}.`);
      recarregar();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };
  // descartar: nada é gravado e a seleção some
  const descartar = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setSelecao(null);
    setErro('');
  }, []);
  const perguntando = !!selecao && !('erro' in selecao) && !pressionando;
  useEffect(() => {
    if (!perguntando) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') descartar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [perguntando, descartar]);
  useEffect(() => { if (!aviso) return; const t = window.setTimeout(() => setAviso(''), 4000); return () => clearTimeout(t); }, [aviso]);

  // as partes da mesma seleção formam um trecho só na lista (desliga de uma vez)
  const grupos = useMemo(() => {
    const m = new Map<number, TrechoManual[]>();
    trechos.forEach(t => { const g = t.grupo ?? t.id; (m.get(g) ?? m.set(g, []).get(g)!).push(t); });
    return [...m.values()];
  }, [trechos]);

  const desligar = async (t: TrechoManual) => {
    try { await api.desligarTrecho(codigo, t.id); recarregar(); } catch (e) { setErro((e as Error).message); }
  };
  const irPara = (t: TrechoManual) => {
    const raiz = doc.current;
    const [r] = raiz ? localizar(raiz, t) : [];
    const bloco = r ? blocoDe(r.startContainer) : raiz?.querySelector(`[data-secao="${t.secao}"][data-bloco="${t.bloco}"]`);
    bloco?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const comNota = relacoes.filter(r => r.nota && r.estado !== 'descartada');
  const atual = opcoes.find(m => m.codigo === codigo);

  return (
    <div className="painel-corpo mt">
      <div className="mt-topo">
        {opcoes.length > 1 ? (
          <select value={codigo} onChange={e => setCodigo(e.target.value)} aria-label="Manual da tela">
            {opcoes.map(m => <option key={m.codigo} value={m.codigo}>{m.codigo} · {m.titulo}</option>)}
          </select>
        ) : <span className="mt-manual">{atual?.codigo} · {atual?.titulo}</span>}
        <span className="mt-links">
          <Link to={`/manuais/${encodeURIComponent(codigo)}/editar`}>Editar manual</Link>
          <button type="button" className="link" onClick={onFicha}>Ficha técnica</button>
        </span>
      </div>

      {/* barra fixa: a dica, o aviso de seleção em dois blocos e a confirmação depois de validar */}
      <div className="mt-acao" role="status">
        {selecao && 'erro' in selecao ? <span className="mt-aviso">{selecao.erro}</span>
          : aviso ? <span className="mt-ok">{aviso}</span>
          : <span className="mt-dica">Selecione no manual o trecho em que <code>{tabela}</code> age (pode pegar vários passos, parágrafos e seções): o Support Nexus pergunta se ele corresponde à tabela.</span>}
        {erro && !perguntando && <p className="erro" role="alert">{erro}</p>}
      </div>

      {/* a pergunta abre junto do trecho; os botões não tiram a seleção do texto (onMouseDown) */}
      {perguntando && selecao && !('erro' in selecao) && createPortal(
        <PerguntaTrecho rect={selecao.rect}>
          <h3 id="mt-pergunta-titulo">Este trecho do material é correspondente à tabela <code>{tabela}</code>?</h3>
          <blockquote>“{selecao.texto.length > 320 ? `${selecao.texto.slice(0, 320)}…` : selecao.texto}”</blockquote>
          <p className="ajuda">
            {selecao.partes.length > 1 && <>{selecao.partes.length} partes do manual ({onde(selecao.partes)}), validadas como um trecho só. </>}
            Validando, o trecho fica em destaque sempre que alguém abrir esta tabela, com o seu nome.</p>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <div className="acoes">
            <button type="button" className="btn" onMouseDown={e => e.preventDefault()} onClick={descartar} disabled={enviando}>Descartar</button>
            <button type="button" className="btn btn-primario" onMouseDown={e => e.preventDefault()} onClick={validar} disabled={enviando}>
              {enviando ? 'Validando…' : 'Validar'}</button>
          </div>
        </PerguntaTrecho>,
        document.body
      )}

      <div className="mt-doc" ref={doc} onPointerDown={() => { setPressionando(true); setAviso(''); }}>
        {manual ? <Documento fluirEstreito manual={manual} aoPaginar={aoPaginar} /> : <p className="vazio">Carregando o manual…</p>}
      </div>

      <div className="secao">
        <h3>Trechos ligados a <code>{tabela}</code> ({grupos.length})</h3>
        {grupos.length ? (
          <ul className="mt-trechos">{grupos.map(g => {
            const t = g[0];
            const faltam = g.filter(x => perdidos.has(x.id)).length;
            return (
              <li key={t.id} className={faltam ? 'perdido' : ''}>
                <button type="button" className="link mt-trecho" onClick={() => irPara(t)}>“{juntar(g)}”</button>
                <small>
                  {onde(g)}{g.length > 1 ? ` · ${g.length} partes` : ''}{t.por ? ` · ${t.por}` : ''}{t.versao ? ` · versão ${t.versao}` : ''}
                  {faltam > 0 && (faltam === g.length ? ' · não encontrado nesta versão do manual' : ` · ${faltam} parte(s) não encontrada(s) nesta versão`)}
                </small>
                <button type="button" className="fechar" aria-label="Desligar este trecho" title="Desligar este trecho" onClick={() => desligar(t)}>×</button>
              </li>
            );
          })}</ul>
        ) : <p className="vazio">Nenhum trecho ligado ainda.</p>}
      </div>

      <div className="secao">
        <h3>Informativos das ligações ({comNota.length})</h3>
        {comNota.length ? (
          <ul className="mt-notas">{comNota.map(r => (
            <li key={r.id}>
              <code>{r.colunas.map(([a, b]) => `${r.origem}.${a} → ${r.destino}.${b}`).join(', ')}</code>
              <p>{r.nota!.texto}</p>
              {r.nota!.por && <small>{r.nota!.por}</small>}
            </li>
          ))}</ul>
        ) : <p className="vazio">Nenhuma ligação desta tabela tem informativo de incidentes. Clique numa ligação no diagrama para incluir.</p>}
      </div>
    </div>
  );
}
