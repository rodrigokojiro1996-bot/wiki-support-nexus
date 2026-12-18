import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Manual } from '../tipos';
import { montarPlano, paginarSlide, visaoGeral, type Medida, type Modo, type Pagina } from './slides';
import { Capa, classeDeMedicao, Fechamento, Medidor, SlidePasso, VisaoGeral } from './SlidesManual';

const LARGURA = 1920;
const BASE = 1004; // fim da área de conteúdo do slide: o mesmo pé do cartão do print
const CELULAR = '(max-width: 720px)';
const ESTREITO = 720; // largura em que o slide reduzido deixa de ser legível

type Props = {
  manual: Manual;
  fluirEstreito?: boolean; // em coluna estreita (painel ao lado do diagrama) usa a página corrida do celular
  aoPaginar?: () => void; // os slides mudaram na tela: quem guarda posições do texto (destaques) procura de novo
  aoTerminar?: () => void; // paginação, fontes e prints prontos: o PDF já pode sair
};

/** Mede a cópia invisível de um slide com a coluna na largura do modo. */
function medirSlide(el: HTMLElement, modo: Modo): { medidas: Medida[]; disponivel: number } {
  el.className = classeDeMedicao(modo);
  const caixa = el.getBoundingClientRect();
  const escala = caixa.width / LARGURA || 1; // telas grandes têm `zoom` na página
  const coluna = el.querySelector('.doc-coluna')!;
  const blocos = new Map<Element, DOMRect>();
  const bruto = [...coluna.querySelectorAll('[data-a]')].map(a => {
    const b = a.closest('[data-b]')!;
    if (!blocos.has(b)) blocos.set(b, b.getBoundingClientRect());
    const rs = a.getClientRects(), bloco = blocos.get(b)!;
    return { b, topo: (rs[0] ?? bloco).top, base: (rs[rs.length - 1] ?? bloco).bottom };
  });
  // respiro da caixa em volta do texto: volta a existir em cada pedaço do bloco
  const respiro = new Map([...blocos].map(([b, r]) => {
    const meus = bruto.filter(x => x.b === b);
    return [b, { antes: Math.max(0, meus[0].topo - r.top), depois: Math.max(0, r.bottom - meus[meus.length - 1].base) }];
  }));
  return {
    medidas: bruto.map(x => ({
      topo: x.topo / escala, base: x.base / escala,
      antes: respiro.get(x.b)!.antes / escala, depois: respiro.get(x.b)!.depois / escala,
    })),
    disponivel: BASE - (coluna.getBoundingClientRect().top - caixa.top) / escala,
  };
}

/**
 * Manual no layout de slides 1920×1080 (capa, visão geral, um slide por passo, fechamento): o mesmo na tela, na prévia
 * do editor, na impressão e no PDF. O que não cabe num slide segue num de continuação, com a medida real do texto.
 * No celular, e no painel estreito ao lado do diagrama, os slides viram uma página corrida.
 */
function Documento({ manual, fluirEstreito = false, aoPaginar, aoTerminar }: Props) {
  const plano = useMemo(() => montarPlano(manual), [manual]);
  const raiz = useRef<HTMLElement>(null);
  const medidor = useRef<HTMLDivElement>(null);
  const paginas = useRef(new Map<string, Pagina[]>()); // por chave do slide: digitar no editor só mede o que mudou
  const [revisao, setRevisao] = useState(0);
  const [celular, setCelular] = useState(() => matchMedia(CELULAR).matches);
  const [imprimindo, setImprimindo] = useState(false);
  // aba Prévia fechada (display: none): não há o que medir; mede quando ela abrir
  const [visivel, setVisivel] = useState(true);
  const [estreito, setEstreito] = useState(false);
  const fluido = (celular || (fluirEstreito && estreito)) && !imprimindo;
  const pendentes = fluido ? [] : plano.slides.filter((s, i) => !paginas.current.has(s.chave) && plano.slides.findIndex(x => x.chave === s.chave) === i);

  useLayoutEffect(() => {
    // a fonte chegou depois da medição: mede tudo de novo
    const chegou = (e: Event) => {
      if (!(e as FontFaceSetLoadEvent).fontfaces.some(f => /selawik/i.test(f.family))) return;
      paginas.current.clear();
      setRevisao(r => r + 1);
    };
    const mq = matchMedia(CELULAR);
    const mudou = () => setCelular(mq.matches);
    // imprimir do celular também sai em slides
    const antes = () => flushSync(() => setImprimindo(true));
    const depois = () => setImprimindo(false);
    document.fonts.addEventListener('loadingdone', chegou);
    mq.addEventListener('change', mudou);
    window.addEventListener('beforeprint', antes);
    window.addEventListener('afterprint', depois);
    return () => {
      document.fonts.removeEventListener('loadingdone', chegou);
      mq.removeEventListener('change', mudou);
      window.removeEventListener('beforeprint', antes);
      window.removeEventListener('afterprint', depois);
    };
  }, []);

  // os slides acompanham a largura disponível
  useLayoutEffect(() => {
    const el = raiz.current!;
    const ajustar = () => {
      setVisivel(el.clientWidth > 0);
      setEstreito(el.clientWidth > 0 && el.clientWidth <= ESTREITO);
      if (el.clientWidth) el.style.setProperty('--escala', String(el.clientWidth / LARGURA));
    };
    ajustar();
    const ro = new ResizeObserver(ajustar);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!pendentes.length || !medidor.current || !raiz.current!.clientWidth) return;
    const copias = new Map([...medidor.current.children].map(el => [(el as HTMLElement).dataset.medir, el as HTMLElement]));
    const uteis = new Set(plano.slides.map(s => s.chave));
    for (const k of paginas.current.keys()) if (!uteis.has(k)) paginas.current.delete(k);
    for (const s of pendentes) paginas.current.set(s.chave, paginarSlide(s, modo => medirSlide(copias.get(s.chave)!, modo)));
    setRevisao(r => r + 1); // já medidos: no próximo desenho não há pendentes
  });

  const pronto = !pendentes.length;
  useLayoutEffect(() => { if (pronto) aoPaginar?.(); }, [pronto, plano, revisao, fluido, aoPaginar]);

  useEffect(() => {
    if (!pronto || !aoTerminar) return;
    let valeu = true;
    (async () => {
      await document.fonts.ready;
      await Promise.all([...raiz.current!.querySelectorAll('img')].map(i => i.decode().catch(() => undefined)));
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (valeu) aoTerminar();
    })();
    return () => { valeu = false; };
  }, [pronto, plano, revisao, aoTerminar]);

  const visao = visaoGeral(plano.etapas);
  const grupos = fluido ? [plano.etapas] : visao.grupos;
  return (
    <article className={`doc${fluido ? ' fluido' : ''}`} ref={raiz}>
      <Capa manual={manual} plano={plano} />
      {grupos.map((g, i) => <VisaoGeral key={i} grupo={g} estilo={visao.estilo} total={plano.etapas.length} continua={i > 0} />)}
      {plano.slides.flatMap((s, i) => {
        const ps: Pagina[] = fluido ? [{ modo: 'fluida', colunas: [[0, s.atomos.length]] }] : paginas.current.get(s.chave) ?? [];
        return ps.map((p, j) => <SlidePasso key={`${i}-${j}`} slide={s} plano={plano} pagina={p} primeira={j === 0} />);
      })}
      <Fechamento whatsapp={manual.suporte_whatsapp} />
      {visivel && pendentes.length > 0 && (
        <div className="doc-medidor" aria-hidden="true" ref={medidor}>
          {pendentes.map(s => <Medidor key={s.chave} slide={s} plano={plano} />)}
        </div>
      )}
    </article>
  );
}

export default memo(Documento);
