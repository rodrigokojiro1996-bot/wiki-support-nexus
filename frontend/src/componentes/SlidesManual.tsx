/** As peças de cada slide do manual. O que vai em cada uma é decidido em slides.ts; a paginação, no Documento. */
import type { ReactNode } from 'react';
import { caminhoTexto } from '../api';
import { textoRodape } from '../dataHora';
import type { Manual } from '../tipos';
import { dividirTitulo, encurtar, faixa, pilulas, type Atomo, type Etapa, type Imagem, type Modo, type Pagina, type Plano, type Slide } from './slides';
import { desenharPartes, inline, type ParteRica } from './textoRico';

const dois = (n: number) => String(n).padStart(2, '0');

// ---------- texto ----------

/** `data-a` marca o átomo, para a medição; o texto do bloco é a soma deles */
const Pedaco = ({ a, i }: { a: Atomo; i: number }) => <span data-a={i}>{a.tipo === 'sql' ? a.texto : inline(a.texto)}</span>;
type Numerado = { a: Atomo; i: number };

/** Átomos seguidos da mesma linha, parágrafo ou item, juntos de novo. */
function partesDe(itens: Numerado[]): ParteRica<ReactNode>[] {
  const partes: ParteRica<ReactNode>[] = [];
  let par = -1;
  for (let k = 0; k < itens.length;) {
    const { a, i } = itens[k];
    const desta: ReactNode[] = [];
    do { desta.push(<Pedaco key={itens[k].i} {...itens[k]} />); k++; } while (k < itens.length && itens[k].a.par === a.par && !itens[k].a.linhas);
    const ultima = partes[partes.length - 1];
    if (a.parte === 'tit') partes.push({ tipo: 'tit', conteudo: desta });
    else if (a.parte === 'li') {
      const item = { nivel: a.nivel ?? 0, conteudo: desta };
      // itens seguidos de blocos de lista diferentes só se separam se houver outra coisa entre eles
      if (ultima?.tipo === 'lista') ultima.itens.push(item); else partes.push({ tipo: 'lista', itens: [item] });
    } else if (ultima?.tipo === 'p' && a.par === par) ultima.linhas.push(<span key={i}>{desta}</span>);
    else partes.push({ tipo: 'p', linhas: [desta], destaque: a.destaque, simples: a.simples });
    par = a.par;
  }
  return partes;
}

const corrido = (itens: Numerado[]) => itens.map(({ a, i }, k) => (
  <span key={i}>{k > 0 && Array.from({ length: a.linhas }, (_, n) => <br key={n} />)}<Pedaco a={a} i={i} /></span>
));

/**
 * Um bloco do manual, inteiro ou o pedaço que coube no slide. `data-secao`/`data-bloco`: o painel ao lado do diagrama
 * acha e destaca por eles os trechos ligados às tabelas. `data-fora`: número, "Atenção." e afins, que não são texto
 * do manual e ficam fora do trecho guardado.
 */
function BlocoTexto({ itens, slide, medindo }: { itens: Numerado[]; slide: Slide; medindo?: boolean }) {
  const { bloco, tipo } = itens[0].a;
  const onde = medindo ? { 'data-b': bloco } : { 'data-secao': slide.secao, 'data-bloco': bloco };
  const comeco = itens[0].i === 0 || slide.atomos[itens[0].i - 1].bloco !== bloco;
  switch (tipo) {
    case 'passo':
      return (
        <div className={`doc-passo${comeco ? '' : ' segue'}`} {...onde}>
          <span className="doc-passo-n" data-fora="">{slide.numeros[bloco]}</span>
          <p>{corrido(itens)}</p>
        </div>
      );
    case 'obs':
      return <p className="doc-obs" {...onde}>{comeco && <b data-fora="">Atenção. </b>}{corrido(itens)}</p>;
    case 'sql':
      return <pre className="doc-sql" {...onde}>{itens.map(x => <Pedaco key={x.i} {...x} />)}</pre>;
    case 'nota': {
      const rotulo = itens.filter(x => x.a.parte === 'rotulo'), corpo = itens.filter(x => x.a.parte !== 'rotulo');
      return (
        <aside className={`doc-nota${slide.atomos.some(a => a.bloco === bloco && a.parte === 'rotulo') ? '' : ' sem-rotulo'}${comeco ? '' : ' segue'}`} {...onde}>
          {rotulo.length > 0 && <p className="doc-nota-rotulo">{rotulo.map(x => <RotuloNota key={x.i} {...x} />)}</p>}
          {corpo.length > 0 && desenharPartes(partesDe(corpo), 'doc-nota-corpo')}
        </aside>
      );
    }
    default:
      return <div className="doc-bloco-texto" {...onde}>{desenharPartes(partesDe(itens), 'doc-texto')}</div>;
  }
}

/** Os dois-pontos do rótulo somem só para quem vê: o texto do bloco, que o trecho guardado repete, continua inteiro */
function RotuloNota({ a, i }: Numerado) {
  return a.texto.endsWith(':')
    ? <span data-a={i}>{inline(a.texto.slice(0, -1))}<span className="doc-oculto">:</span></span>
    : <Pedaco a={a} i={i} />;
}

function Blocos({ slide, de, ate, medindo }: { slide: Slide; de: number; ate: number; medindo?: boolean }) {
  const grupos: Numerado[][] = [];
  for (let i = de; i < ate; i++) {
    const a = slide.atomos[i], ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo[0].a.bloco === a.bloco) ultimo.push({ a, i }); else grupos.push([{ a, i }]);
  }
  return <>{grupos.map(g => <BlocoTexto key={g[0].i} itens={g} slide={slide} medindo={medindo} />)}</>;
}

// ---------- slides ----------

/** Um slide na tela: a moldura tem o tamanho que aparece e o slide, sempre 1920×1080, é escalado dentro dela. */
export function Moldura({ id, classe, rotulo, children }: { id?: string; classe: string; rotulo: string; children: ReactNode }) {
  return (
    <section id={id} className="doc-moldura" aria-label={rotulo}>
      <div className={`doc-slide ${classe}`}>{children}</div>
    </section>
  );
}

const LOGO_REDE = <img className="doc-logo-rede" src="/marca/logo-associadas-branco.png" alt="Farmácias Associadas" />;
const LOGO_SPA = <img className="doc-logo-spa" src="/marca/logo-spa.png" alt="SPA, Sistema Próprio Associadas" />;

export function Capa({ manual, plano }: { manual: Manual; plano: Plano }) {
  const linhas = dividirTitulo(manual.titulo);
  const maior = Math.max(...linhas.map(l => l.length));
  const { visiveis, resto } = pilulas(plano.etapas.map(e => e.titulo));
  const local = manual.caminho.slice(-2).map(p => p.titulo).join(' · ');
  return (
    <Moldura classe="doc-capa" rotulo="Capa">
      <div className="doc-capa-texto">
        <p className="doc-olho">Manual de procedimento · {manual.modulo_nome}</p>
        <div className="doc-capa-meio">
          <h1 className="doc-capa-titulo" data-faixa={faixa(maior, [20, 27, 38])}>{linhas[0]}{linhas[1] && <> <em>{linhas[1]}</em></>}</h1>
          {manual.subtitulo && <p className="doc-capa-sub" data-faixa={faixa(manual.subtitulo.length, [90, 220])}>{manual.subtitulo}</p>}
          {visiveis.length > 0 && (
            <ul className="doc-pilulas" aria-label="Etapas">
              {visiveis.map((t, i) => <li key={i}>{t}</li>)}
              {resto > 0 && <li aria-label={`e mais ${resto} etapas`}>+{resto}</li>}
            </ul>
          )}
        </div>
        <footer className="doc-capa-pe">
          <p><span>Versão {manual.versao}</span><span>Suporte SPA</span></p>
          <p className="doc-capa-dados">
            {manual.tipo === 'chamado' && <b>Chamado frequente</b>}
            <span>{manual.codigo}</span>
            {manual.caminho.length > 0 && <span>{caminhoTexto(manual.modulo_nome, manual.caminho)}</span>}
            <span>{textoRodape(manual.alterado_em)}</span>
          </p>
        </footer>
      </div>
      <div className="doc-painel">
        {LOGO_REDE}<i aria-hidden="true" />{LOGO_SPA}
        <p>{local || 'Base de conhecimento'}</p>
      </div>
    </Moldura>
  );
}

const passosDe = (e: Etapa) => (e.de === null ? 'Sem conteúdo' : e.de === e.ate ? `Passo ${e.de}` : `Passos ${e.de} a ${e.ate}`);

export function VisaoGeral({ grupo, estilo, total, continua }: { grupo: Etapa[]; estilo: string; total: number; continua: boolean }) {
  return (
    <Moldura classe={`doc-visao ${estilo}`} rotulo="Visão geral">
      <p className="doc-olho">O processo em {total} {total === 1 ? 'etapa' : 'etapas'}</p>
      <h2 className="doc-visao-titulo">Visão geral{continua && <small>continuação</small>}</h2>
      <ol className="doc-cartoes" data-n={Math.min(4, Math.max(2, total))}>
        {grupo.map(e => (
          <li key={e.n}>
            <a href={`#secao-${e.n}`} className={e.n === total && total > 1 ? 'ultimo' : undefined}>
              <b>{dois(e.n)}</b>
              <strong>{encurtar(e.titulo, estilo === 'grande' ? 90 : 52)}</strong>
              {e.resumo && <span>{encurtar(e.resumo, estilo !== 'grande' || total === 4 ? 58 : total === 3 ? 84 : 120)}</span>}
              <small>{passosDe(e)}</small>
            </a>
          </li>
        ))}
      </ol>
    </Moldura>
  );
}

function Print({ imagem, secao, repetida }: { imagem: Imagem; secao: number; repetida?: boolean }) {
  const onde = repetida ? {} : { 'data-secao': secao, 'data-bloco': imagem.bloco };
  return (
    <figure className="doc-cartao" {...onde}>
      {imagem.arquivo
        ? <img src={`/api/imagens/${imagem.arquivo.split('/').map(encodeURIComponent).join('/')}`} alt={repetida ? '' : imagem.legenda || 'Print da tela'} loading="eager"
            // print pequeno cresce um pouco, sem ficar borrado
            onLoad={e => e.currentTarget.style.setProperty('--natural', String(e.currentTarget.naturalWidth))} />
        : <div className="doc-pendente"><b>Print pendente</b>{imagem.legenda && <span>{imagem.legenda}</span>}</div>}
      {imagem.arquivo && imagem.legenda && !repetida && <figcaption>{imagem.legenda}</figcaption>}
    </figure>
  );
}

function Cabecalho({ slide, plano, medindo, continua }: { slide: Slide; plano: Plano; medindo?: boolean; continua?: boolean }) {
  const onde = slide.blocoTitulo === null || medindo || continua ? {} : { 'data-secao': slide.secao, 'data-bloco': slide.blocoTitulo };
  const etapas = plano.etapas.length;
  return (
    <header className="doc-cab">
      <p className="doc-olho">Etapa {dois(slide.secao)} de {dois(etapas)}{slide.blocoTitulo !== null && ` · ${plano.etapas[slide.secao - 1].titulo}`}</p>
      <div className="doc-cab-linha">
        <h2 className="doc-titulo" data-faixa={faixa(slide.titulo.length, [44, 60, 110])} {...onde}>{inline(slide.titulo)}</h2>
        {slide.passo !== null && <span className="doc-n-passo">Passo {slide.passo} de {plano.total}{continua && ' · continuação'}</span>}
      </div>
    </header>
  );
}

export function SlidePasso({ slide, plano, pagina, primeira }: { slide: Slide; plano: Plano; pagina: Pagina; primeira: boolean }) {
  const { modo, colunas } = pagina;
  const continua = !primeira || slide.continuacao;
  const comPrint = slide.imagem && (modo === 'imagem' || modo === 'print' || modo === 'fluida');
  return (
    <Moldura id={slide.primeiro && primeira ? `secao-${slide.secao}` : undefined} classe={`doc-etapa modo-${modo}`}
      rotulo={`${slide.titulo}${continua ? ', continuação' : ''}`}>
      <Cabecalho slide={slide} plano={plano} continua={continua} />
      <div className="doc-corpo">
        {colunas.map(([de, ate]) => {
          // avisos depois dos passos: no pé da coluna, ao lado do print
          const pe = modo === 'imagem' ? Math.min(ate, Math.max(de, slide.finais)) : ate;
          return (
            <div key={de} className="doc-coluna">
              <Blocos slide={slide} de={de} ate={pe} />
              {pe < ate && <div className="doc-pe"><Blocos slide={slide} de={pe} ate={ate} /></div>}
            </div>
          );
        })}
        {comPrint && <Print imagem={slide.imagem!} secao={slide.secao} repetida={pagina.repetida} />}
        {!slide.atomos.length && !slide.imagem && slide.passo === null && <p className="doc-vazio">Esta etapa ainda não tem conteúdo.</p>}
      </div>
    </Moldura>
  );
}

/** Cópia invisível do slide, numa coluna só, para o Documento medir. Sem `data-bloco`: não é o texto que a pessoa vê. */
export function Medidor({ slide, plano }: { slide: Slide; plano: Plano }) {
  return (
    <div className="doc-slide doc-etapa" data-medir={slide.chave}>
      <Cabecalho slide={slide} plano={plano} medindo />
      <div className="doc-corpo"><div className="doc-coluna"><Blocos slide={slide} de={0} ate={slide.atomos.length} medindo /></div></div>
    </div>
  );
}

export function Fechamento({ whatsapp }: { whatsapp?: string | null }) {
  return (
    <Moldura classe="doc-fim" rotulo="Precisa de ajuda?">
      <div className="doc-fim-texto">
        <p className="doc-olho">Precisa de ajuda?</p>
        <h2 className="doc-fim-titulo">Dúvidas sobre este procedimento?</h2>
        <p className="doc-fim-sub">Fale com o Suporte SPA.</p>
      </div>
      <div className="doc-painel">
        {whatsapp && <div className="doc-fone"><p>Suporte SPA · WhatsApp</p><strong>{whatsapp}</strong></div>}
        <div className="doc-fim-logos">{LOGO_REDE}<i aria-hidden="true" />{LOGO_SPA}</div>
      </div>
    </Moldura>
  );
}

export const classeDeMedicao = (modo: Modo) => `doc-slide doc-etapa modo-${modo}`;
