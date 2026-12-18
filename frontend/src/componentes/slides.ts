/**
 * O manual em slides de 1920×1080: daqui sai o que vai em cada slide; o Documento desenha e mede.
 *   montarPlano → slides lógicos (seção = etapa; subtítulo abre um slide; a imagem vai no cartão ao lado)
 *   paginarSlide → divide o slide que não cabe em slides de continuação, com as medidas tiradas do DOM
 * Nada aqui toca o DOM: dá para testar sem navegador.
 */
import type { Bloco, Manual } from '../tipos';
import { partesRicas } from './textoRico';

export type TipoTexto = Exclude<Bloco['tipo'], 'imagem'>;

/** Menor pedaço que pode mudar de slide: uma frase, um item de lista, uma linha de SQL ou um título de trecho. */
export type Atomo = {
  bloco: number; tipo: TipoTexto;
  parte: 'rotulo' | 'tit' | 'p' | 'li' | 'sql'; // rotulo: a primeira linha da nota, quando termina em ":"
  par: number;       // parágrafo ou item dentro do bloco
  linhas: number;    // quebras de linha antes dele, dentro do mesmo parágrafo
  texto: string;
  quebra: 0 | 1 | 2; // se um slide novo começar aqui, corta entre: 0 blocos · 1 parágrafos, itens ou linhas · 2 frases
  nivel?: number; destaque?: boolean; simples?: boolean;
};
export type Imagem = { bloco: number; arquivo: string; legenda: string };
export type Slide = {
  secao: number; titulo: string;
  blocoTitulo: number | null;      // o subtítulo que virou título; null quando o título é o da seção
  primeiro: boolean;               // primeiro da seção: recebe a âncora #secao-N
  atomos: Atomo[];
  finais: number;                  // a partir deste átomo só há avisos (obs e nota): ficam no pé da coluna do print
  numeros: Record<number, string>; // bloco do passo → número da bolinha
  imagem: Imagem | null;
  passo: number | null;            // "Passo X de N"
  continuacao: boolean;            // só mais um print do passo anterior: não conta como passo novo
  chave: string;                   // muda quando muda algo que altera as medidas
};
export type Etapa = { n: number; titulo: string; resumo: string; de: number | null; ate: number | null };
export type Plano = { etapas: Etapa[]; slides: Slide[]; total: number };

const MAXIMO_PEDACO = 280;        // frase maior que isso também pode ser cortada, entre palavras
const MAXIMO_TITULO = 140;        // subtítulo maior que isso não cabe como título: vai para o texto do slide
const MARCACAO = /\*\*[^*]+\*\*|\[ [^\]\n]+ \]/g;

// ---------- texto em pedaços ----------

/** Onde cortar `texto` (a partir de `ini`) para o pedaço não passar do máximo: depois de um espaço, ou onde der. */
function corteForcado(texto: string, ini: number, livre: (i: number) => boolean): number {
  const limite = ini + MAXIMO_PEDACO;
  for (let i = limite; i > ini + MAXIMO_PEDACO / 2; i--) if (/\s/.test(texto[i - 1]) && livre(i)) return i;
  for (let i = limite; i < texto.length; i++) if (livre(i)) return /[\uDC00-\uDFFF]/.test(texto[i]) ? i + 1 : i;
  return texto.length;
}

/** Frases do texto, sem cortar no meio de um negrito ou botão. A soma dos pedaços é o próprio texto. */
export function dividirFrases(texto: string): string[] {
  // negrito ou botão enorme: vira vários seguidos, para poder ser cortado
  texto = texto.replace(MARCACAO, m => {
    if (m.length <= MAXIMO_PEDACO) return m;
    const [abre, fecha, miolo] = m.startsWith('**') ? ['**', '**', m.slice(2, -2)] : ['[ ', ' ]', m.slice(2, -2)];
    return dividirFrases(miolo).map(p => abre + p + fecha).join('');
  });
  const presos = [...texto.matchAll(MARCACAO)].map(m => [m.index, m.index + m[0].length]);
  const livre = (i: number) => !presos.some(([a, b]) => i > a && i < b);
  const cortes = [...texto.matchAll(/[.!?;:…]["”')\]*]*\s+/g)].map(m => m.index + m[0].length).filter(i => i < texto.length && livre(i));
  const pedacos: string[] = [];
  let ini = 0;
  for (const fim of [...cortes, texto.length]) {
    while (fim - ini > MAXIMO_PEDACO) {
      const c = Math.min(fim, corteForcado(texto, ini, livre));
      pedacos.push(texto.slice(ini, c));
      ini = c;
    }
    if (fim > ini) pedacos.push(texto.slice(ini, fim));
    ini = fim;
  }
  return pedacos;
}

/** Os átomos de um bloco de texto, na ordem. */
export function atomosDe(b: { tipo: TipoTexto; texto: string }, bloco: number): Atomo[] {
  const saida: Atomo[] = [];
  const par = { n: -1 };
  type Extra = Pick<Atomo, 'nivel' | 'destaque' | 'simples'>;
  const incluir = (parte: Atomo['parte'], pedacos: string[], linhas: number, extra: Extra = {}) =>
    pedacos.forEach((texto, i) => saida.push({
      bloco, tipo: b.tipo, parte, par: par.n, linhas: i ? 0 : linhas, texto, ...extra,
      quebra: !saida.length ? 0 : i ? 2 : 1,
    }));
  const frases = (t: string) => dividirFrases(t.replace(/\s->\s/g, ' → '));

  if (b.tipo === 'sql') {
    const ls = b.texto.split('\n');
    ls.forEach((l, i) => {
      par.n++;
      const linha = i < ls.length - 1 ? `${l}\n` : l;
      const pedacos: string[] = [];
      for (let c = 0; c < linha.length; c += MAXIMO_PEDACO) pedacos.push(linha.slice(c, c + MAXIMO_PEDACO));
      incluir('sql', pedacos, 0);
    });
    return saida;
  }
  if (b.tipo === 'passo' || b.tipo === 'obs') {
    par.n++;
    let vazias = 0;
    for (const l of b.texto.split('\n')) {
      if (l.trim()) { incluir('p', frases(l.trim()), saida.length ? vazias + 1 : 0); vazias = 0; } else vazias++;
    }
    return saida;
  }
  if (b.tipo === 'subtitulo') {
    par.n++;
    incluir('tit', frases(b.texto), 0);
    return saida;
  }

  partesRicas(b.texto).forEach((p, i, todas) => {
    if (p.tipo === 'lista') {
      for (const it of p.itens) { par.n++; incluir('li', frases(it.conteudo), 0, { nivel: it.nivel }); }
      return;
    }
    par.n++;
    if (p.tipo === 'tit') {
      const rotulo = b.tipo === 'nota' && i === 0 && todas.length > 1 && p.conteudo.endsWith(':');
      incluir(rotulo ? 'rotulo' : 'tit', frases(p.conteudo), 0);
      return;
    }
    let ls = p.linhas;
    if (b.tipo === 'nota' && i === 0 && ls.length > 1 && ls[0].endsWith(':') && ls[0].length <= 100) {
      incluir('rotulo', frases(ls[0]), 0);
      ls = ls.slice(1);
      par.n++;
    }
    ls.forEach((l, j) => incluir('p', frases(l), j ? 1 : 0, { destaque: p.destaque && j === 0 && ls === p.linhas, simples: p.simples }));
  });
  return saida;
}

// ---------- slides lógicos ----------

const semMarcacao = (t: string) => t.replace(/\s->\s/g, ' → ').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\[ ([^\]\n]+) \]/g, '$1').replace(/\s+/g, ' ').trim();

export function encurtar(texto: string, maximo: number): string {
  if (texto.length <= maximo) return texto;
  const corte = texto.slice(0, maximo - 1);
  const espaco = corte.lastIndexOf(' ');
  return `${(espaco >= maximo / 2 ? corte.slice(0, espaco) : corte).replace(/[\s.,;:·–-]+$/, '')}…`;
}

/** Resumo da etapa no cartão da visão geral: os títulos dos passos ou, sem eles, o começo do texto. */
function resumoDe(blocos: Bloco[]): string {
  const titulos = blocos.filter(b => b.tipo === 'subtitulo').map(b => semMarcacao(b.texto));
  if (titulos.length) return encurtar(titulos.join(' · '), 120);
  const texto = blocos.find(b => b.tipo === 'passo' || b.tipo === 'texto') ?? blocos.find(b => b.tipo === 'nota' || b.tipo === 'obs');
  if (texto) return encurtar(semMarcacao(texto.texto.replace(/^[ \t]*[•\-*▪◦●]\s+/gm, '')), 120);
  return blocos.some(b => b.tipo === 'sql') ? 'Consulta no banco de dados.' : '';
}

export function montarPlano(manual: Pick<Manual, 'secoes'>): Plano {
  const slides: Slide[] = [];
  const etapas: Etapa[] = [];
  let total = 0;

  manual.secoes.forEach((s, si) => {
    const secao = si + 1, inicio = slides.length, passosAntes = total;
    let atual: Slide | null = null;
    let passos = 0; // a numeração recomeça em cada título e segue enquanto o título for o mesmo
    const abrir = (titulo: string, blocoTitulo: number | null) => {
      slides.push(atual = {
        secao, titulo, blocoTitulo, primeiro: slides.length === inicio, atomos: [], finais: 0, numeros: {},
        imagem: null, passo: null, continuacao: false, chave: '',
      });
      return atual;
    };
    const tituloAtual = () => (atual ? [atual.titulo, atual.blocoTitulo] as const : [s.titulo, null] as const);
    // o print já está no slide: o próximo passo é do slide seguinte. Exceção: print que abre o assunto e é o único
    // dele, com os passos só depois
    let comPrintAntes: Slide | null = null;
    const printAbreSozinho = (a: Slide, i: number) => {
      if (a === comPrintAntes) return true;
      const fim = s.blocos.findIndex((b, j) => j > i && b.tipo === 'subtitulo');
      const anterior = slides[slides.length - 2];
      const sim = !a.atomos.length && !(anterior && anterior.secao === secao && anterior.titulo === a.titulo && anterior.blocoTitulo === a.blocoTitulo)
        && !s.blocos.slice(i, fim < 0 ? undefined : fim).some(b => b.tipo === 'imagem');
      if (sim) comPrintAntes = a;
      return sim;
    };

    s.blocos.forEach((b, i) => {
      if (b.tipo === 'imagem') {
        const a = !atual || atual.imagem ? abrir(...tituloAtual()) : atual;
        a.imagem = { bloco: i, arquivo: b.arquivo, legenda: b.legenda };
        return;
      }
      if (b.tipo === 'subtitulo') {
        passos = 0;
        // dois subtítulos seguidos: o segundo fica dentro do slide, que senão sairia só com o título
        const soTitulo: boolean = !!atual && atual.blocoTitulo !== null && !atual.atomos.length && !atual.imagem;
        if (b.texto.length <= MAXIMO_TITULO && !soTitulo) { abrir(b.texto, i); return; }
        if (!soTitulo) abrir(s.titulo, null);
        atual!.atomos.push(...atomosDe(b, i));
        return;
      }
      const aviso = b.tipo === 'obs' || b.tipo === 'nota';
      const a = !atual || (!aviso && atual.imagem && !printAbreSozinho(atual, i)) ? abrir(...tituloAtual()) : atual;
      a.atomos.push(...atomosDe(b, i));
      if (!aviso) a.finais = a.atomos.length;
      if (b.tipo === 'passo') a.numeros[i] = b.rotulo?.trim().replace(/\.$/, '') || String(++passos);
      if (b.tipo === 'passo' && b.rotulo?.trim()) passos++;
    });
    if (!atual) abrir(s.titulo, null); // seção vazia: o título e a âncora continuam

    for (const [i, sl] of slides.slice(inicio).entries()) {
      const vazio = !sl.atomos.length && !sl.imagem && sl.blocoTitulo === null;
      sl.continuacao = i > 0 && !sl.atomos.length && sl.titulo === slides[inicio + i - 1].titulo;
      if (!vazio && !sl.continuacao) total++;
      sl.passo = vazio ? null : total;
      sl.chave = JSON.stringify([sl.titulo, sl.blocoTitulo === null ? '' : s.titulo, sl.atomos, sl.numeros, !!sl.imagem]);
    }
    etapas.push({
      n: secao, titulo: s.titulo, resumo: resumoDe(s.blocos),
      de: total > passosAntes ? passosAntes + 1 : null, ate: total > passosAntes ? total : null,
    });
  });
  return { etapas, slides, total };
}

// ---------- paginação ----------

/** Onde o átomo ficou na coluna; antes/depois: respiro da caixa do bloco (nota, SQL) acima do primeiro e abaixo do último */
export type Medida = { topo: number; base: number; antes: number; depois: number };
export type Trecho = [number, number]; // átomos [de, até)
/**
 * imagem: coluna estreita + print · larga: uma coluna · duas: duas colunas · print: só o print · fluida: celular, sem corte
 */
export type Modo = 'imagem' | 'larga' | 'duas' | 'print' | 'fluida';
export type Pagina = { modo: Modo; colunas: Trecho[]; repetida?: boolean };

const CHEIO = .6; // fração da coluna que precisa ficar ocupada para valer a pena cortar num ponto melhor

const altura = (m: Medida[], de: number, ate: number) => (ate > de ? m[ate - 1].base - m[de].topo + m[de].antes + m[ate - 1].depois : 0);
const ehTitulo = (a: Atomo | undefined) => a?.parte === 'tit' || a?.parte === 'rotulo';

/** Fim da coluna que começa em `de`: o máximo que cabe, cortando entre blocos quando não deixa buraco. */
function fimDaColuna(at: Atomo[], m: Medida[], de: number, disponivel: number): number {
  let cabe = de + 1;
  while (cabe < at.length && altura(m, de, cabe + 1) <= disponivel) cabe++;
  if (cabe >= at.length) return at.length;
  let melhor = 0;
  for (const nivel of [0, 1, 2]) {
    let c = cabe;
    while (c > de && (at[c].quebra > nivel || ehTitulo(at[c - 1]))) c--;
    if (c <= de) continue;
    if (altura(m, de, c) >= disponivel * CHEIO) return c;
    melhor = Math.max(melhor, c);
  }
  return melhor || cabe;
}

/** Último slide em duas colunas: divide por igual, em vez de encher a primeira e deixar a segunda quase vazia. */
function equilibrar(at: Atomo[], m: Medida[], de: number, ate: number, disponivel: number): Trecho[] {
  let melhor = -1, custo = Infinity;
  for (let c = de + 1; c < ate; c++) {
    if (ehTitulo(at[c - 1])) continue;
    const maior = Math.max(altura(m, de, c), altura(m, c, ate));
    if (maior > disponivel) continue;
    const este = maior + at[c].quebra * 60 + (altura(m, c, ate) > altura(m, de, c) ? 20 : 0);
    if (este < custo) { custo = este; melhor = c; }
  }
  return melhor < 0 ? [[de, ate]] : [[de, melhor], [melhor, ate]];
}

export function paginar(at: Atomo[], m: Medida[], disponivel: number, colunas: 1 | 2): Trecho[][] {
  const paginas: Trecho[][] = [];
  for (let i = 0; i < at.length;) {
    const inicio = i, pagina: Trecho[] = [];
    for (let c = 0; c < colunas && i < at.length; c++) {
      const fim = fimDaColuna(at, m, i, disponivel);
      pagina.push([i, fim]);
      i = fim;
    }
    paginas.push(colunas === 2 && i >= at.length ? equilibrar(at, m, inicio, i, disponivel) : pagina);
  }
  return paginas;
}

/** `medir` devolve as medidas dos átomos com a largura de coluna daquele modo, e a altura que sobra para eles. */
export function paginarSlide(s: Slide, medir: (modo: Modo) => { medidas: Medida[]; disponivel: number }): Pagina[] {
  const at = s.atomos;
  if (!at.length) return [{ modo: s.imagem ? 'print' : 'larga', colunas: [] }];
  const em = (modo: Modo, colunas: 1 | 2): Pagina[] => {
    const { medidas, disponivel } = medir(modo);
    return paginar(at, medidas, disponivel, colunas).map(c => ({ modo, colunas: c }));
  };
  if (s.imagem) {
    const p = em('imagem', 1);
    if (p.length <= 2) return p.map((x, i) => ({ ...x, repetida: i > 0 })); // o print acompanha a continuação
  }
  // SQL precisa da largura toda: em duas colunas quase toda linha quebraria
  const larga = em('larga', 1);
  const texto = larga.length > 1 && !at.some(a => a.tipo === 'sql') ? em('duas', 2) : larga;
  return s.imagem ? [...texto, { modo: 'print', colunas: [] }] : texto;
}

// ---------- capa e visão geral ----------

/** O título em duas linhas de tamanho parecido: "Gerar uma Nota" / "Fiscal de Venda". */
export function dividirTitulo(titulo: string): [string, string] {
  const palavras = titulo.trim().split(/\s+/);
  let melhor = palavras.length, menor = Infinity;
  for (let i = 1; i < palavras.length; i++) {
    const dif = Math.abs(palavras.slice(0, i).join(' ').length - palavras.slice(i).join(' ').length);
    if (dif < menor) { menor = dif; melhor = i; }
  }
  return [palavras.slice(0, melhor).join(' '), palavras.slice(melhor).join(' ')];
}

/** Faixa de tamanho (0 = o da referência) conforme o comprimento. */
export const faixa = (tamanho: number, limites: number[]) => {
  const i = limites.findIndex(l => tamanho <= l);
  return i < 0 ? limites.length : i;
};

/** Etapas em pílulas na capa: as que cabem em duas fileiras, e quantas ficaram de fora. */
export function pilulas(titulos: string[], largura = 1040, fileiras = 2): { visiveis: string[]; resto: number } {
  const larguraDe = (t: string) => 64 + t.length * 13.4;
  const visiveis: string[] = [];
  let fila = 1, x = 0;
  for (const [i, t] of titulos.entries()) {
    const curto = encurtar(t, 36), w = larguraDe(curto);
    const reserva = i < titulos.length - 1 && fila === fileiras ? larguraDe('+99') : 0;
    if (x + w + reserva > largura && x > 0) {
      if (fila === fileiras) break;
      fila++;
      x = 0;
    }
    visiveis.push(curto);
    x += w;
  }
  return { visiveis, resto: titulos.length - visiveis.length };
}

/** Cartões por slide da visão geral: até 4 grandes, até 16 em duas fileiras e, acima disso, sem resumo. */
export function visaoGeral(etapas: Etapa[]): { estilo: 'grande' | 'media' | 'densa'; grupos: Etapa[][] } {
  const estilo = etapas.length <= 4 ? 'grande' : etapas.length <= 16 ? 'media' : 'densa';
  const n = estilo === 'densa' ? 12 : 8;
  return { estilo, grupos: Array.from({ length: Math.ceil(etapas.length / n) }, (_, i) => etapas.slice(i * n, i * n + n)) };
}
