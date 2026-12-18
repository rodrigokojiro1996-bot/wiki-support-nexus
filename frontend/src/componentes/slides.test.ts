import { describe, expect, it } from 'vitest';
import type { Bloco } from '../tipos';
import { atomosDe, dividirFrases, dividirTitulo, encurtar, montarPlano, paginarSlide, pilulas, visaoGeral, type Medida, type Modo, type Slide } from './slides';

const sub = (texto: string): Bloco => ({ tipo: 'subtitulo', texto });
const passo = (texto: string, rotulo?: string): Bloco => ({ tipo: 'passo', texto, rotulo });
const texto = (t: string): Bloco => ({ tipo: 'texto', texto: t });
const obs = (t: string): Bloco => ({ tipo: 'obs', texto: t });
const img = (n = 1): Bloco => ({ tipo: 'imagem', arquivo: `X/${n}.png`, legenda: '' });
const plano = (...secoes: Bloco[][]) => montarPlano({ secoes: secoes.map((blocos, i) => ({ titulo: `Seção ${i + 1}`, blocos })) });

/** medidas de mentira: cada átomo é uma linha de 40px, com 10px entre blocos */
const medir = (s: Slide, disponivel = 400) => (_: Modo) => {
  let y = 0;
  const medidas: Medida[] = s.atomos.map((a, i) => {
    if (i && a.quebra === 0) y += 10;
    const topo = y;
    y += 40;
    return { topo, base: y, antes: 0, depois: 0 };
  });
  return { medidas, disponivel };
};

describe('montarPlano', () => {
  it('cada subtítulo abre um slide, com o print que vem depois dos passos', () => {
    const p = plano([sub('Abra o menu'), passo('a'), passo('b'), img(1), sub('Escolha'), passo('c'), img(2)], [sub('Grave'), passo('d'), img(3), obs('cuidado')]);
    expect(p.slides.map(s => [s.titulo, s.imagem?.arquivo, s.passo, Object.values(s.numeros)])).toEqual([
      ['Abra o menu', 'X/1.png', 1, ['1', '2']], ['Escolha', 'X/2.png', 2, ['1']], ['Grave', 'X/3.png', 3, ['1']],
    ]);
    expect(p.total).toBe(3);
    expect(p.etapas.map(e => [e.de, e.ate])).toEqual([[1, 2], [3, 3]]);
    expect(p.slides.map(s => s.primeiro)).toEqual([true, false, true]);
    // o aviso depois do print continua no slide dele, no pé
    expect(p.slides[2].atomos.map(a => a.tipo)).toEqual(['passo', 'obs']);
    expect(p.slides[2].finais).toBe(1);
  });

  it('sem subtítulo o título é o da seção, e a numeração segue de um print para o outro', () => {
    const p = plano([passo('a'), img(1), passo('b'), img(2)]);
    expect(p.slides.map(s => [s.titulo, s.blocoTitulo, Object.values(s.numeros)])).toEqual([['Seção 1', null, ['1']], ['Seção 1', null, ['2']]]);
    expect(p.total).toBe(2);
  });

  it('segundo print seguido é continuação: não conta como passo', () => {
    const p = plano([passo('a'), img(1), img(2)], [texto('só texto')]);
    expect(p.slides.map(s => [s.passo, s.continuacao])).toEqual([[1, false], [1, true], [2, false]]);
    expect(p.total).toBe(2);
  });

  it('print único que abre o assunto fica com os passos que vêm depois', () => {
    expect(plano([img(1), passo('a'), passo('b')]).slides).toHaveLength(1);
    expect(plano([img(1), passo('a'), img(2)]).slides).toHaveLength(2);
  });

  it('seção vazia mantém o slide e a âncora, sem contar passo', () => {
    const p = plano([], [passo('a')]);
    expect(p.slides.map(s => [s.primeiro, s.passo])).toEqual([[true, null], [true, 1]]);
    expect(p.etapas[0].de).toBeNull();
  });

  it('respeita a numeração original dos manuais importados', () => {
    expect(Object.values(plano([passo('a', '1.1.'), passo('b')]).slides[0].numeros)).toEqual(['1.1', '2']);
  });

  it('subtítulos seguidos e subtítulo enorme não perdem texto', () => {
    const p = plano([sub('Parte 1'), sub('Detalhe'), passo('a')], [sub('x'.repeat(400))]);
    expect(p.slides.map(s => s.titulo)).toEqual(['Parte 1', 'Seção 2']);
    expect(p.slides[0].atomos[0]).toMatchObject({ texto: 'Detalhe', parte: 'tit', bloco: 1 });
    expect(p.slides[1].atomos.map(a => a.texto).join('')).toBe('x'.repeat(400));
  });
});

describe('texto em pedaços', () => {
  it('divide por frase sem cortar negrito nem botão, e a soma é o texto', () => {
    const t = 'Abra **Caixa. Fechamento.** Depois clique em [ Sim. Ok ]. Pronto!';
    expect(dividirFrases(t)).toEqual(['Abra **Caixa. Fechamento.** ', 'Depois clique em [ Sim. Ok ]. ', 'Pronto!']);
  });

  it('frase, palavra e negrito enormes também se dividem', () => {
    for (const t of ['palavra '.repeat(200), 'x'.repeat(2000)]) {
      const p = dividirFrases(t);
      expect(p.length).toBeGreaterThan(4);
      expect(p.join('')).toBe(t);
    }
    const n = dividirFrases(`**${'palavra '.repeat(200)}**`);
    expect(n.length).toBeGreaterThan(4);
    expect(n.join('').replaceAll('*', '')).toBe('palavra '.repeat(200));
  });

  it('a primeira linha da nota terminada em ":" vira o rótulo', () => {
    const partes = (t: string) => atomosDe({ tipo: 'nota', texto: t }, 0).map(a => a.parte);
    expect(partes('Pendente:\n\nA nota fica pendente.')).toEqual(['rotulo', 'p']);
    expect(partes('Pendente:\nA nota fica pendente.')).toEqual(['rotulo', 'p']);
    expect(partes('A nota fica pendente.')).toEqual(['p']);
  });

  it('SQL: uma linha por átomo, com as quebras', () => {
    expect(atomosDe({ tipo: 'sql', texto: 'SELECT 1\n\nFROM x' }, 0).map(a => a.texto)).toEqual(['SELECT 1\n', '\n', 'FROM x']);
  });
});

describe('paginarSlide', () => {
  const um = (blocos: Bloco[]) => plano(blocos).slides[0];
  const cobre = (s: Slide, ps: ReturnType<typeof paginarSlide>) =>
    expect(ps.flatMap(p => p.colunas).flatMap(([a, b]) => Array.from({ length: b - a }, (_, i) => a + i))).toEqual(s.atomos.map((_, i) => i));

  it('cabe: um slide numa coluna', () => {
    const s = um([passo('a'), passo('b')]);
    expect(paginarSlide(s, medir(s))).toEqual([{ modo: 'larga', colunas: [[0, 2]] }]);
  });

  it('não cabe: duas colunas e slides de continuação, sem perder nem repetir', () => {
    const s = um(Array.from({ length: 22 }, (_, i) => passo(`passo ${i}`)));
    const ps = paginarSlide(s, medir(s));
    expect(ps.length).toBe(2);
    expect(ps.every(p => p.modo === 'duas')).toBe(true);
    cobre(s, ps);
  });

  it('bloco que sozinho não cabe é dividido; título de trecho não fica sozinho no fim', () => {
    const s = um([texto(`Campos:\n\n${Array.from({ length: 8 }, (_, i) => `- item ${i}`).join('\n')}\n\nOutros:\n\n${'Frase curta. '.repeat(40)}`)]);
    const ps = paginarSlide(s, medir(s));
    cobre(s, ps);
    for (const [, fim] of ps.flatMap(p => p.colunas)) expect(s.atomos[fim - 1].parte).not.toBe('tit');
  });

  it('com print: a continuação repete o print; texto demais vai para slides largos e o print para o fim', () => {
    const curto = um([...Array.from({ length: 12 }, (_, i) => passo(`p${i}`)), img()]);
    expect(paginarSlide(curto, medir(curto)).map(p => [p.modo, p.repetida])).toEqual([['imagem', false], ['imagem', true]]);
    const longo = um([...Array.from({ length: 60 }, (_, i) => passo(`p${i}`)), img()]);
    const ps = paginarSlide(longo, medir(longo));
    expect(ps[0].modo).toBe('duas');
    expect(ps[ps.length - 1].modo).toBe('print');
    cobre(longo, ps);
  });

  it('SQL fica numa coluna larga', () => {
    const s = um([{ tipo: 'sql', texto: Array.from({ length: 25 }, (_, i) => `linha ${i}`).join('\n') }]);
    const ps = paginarSlide(s, medir(s));
    expect(ps.map(p => p.modo)).toEqual(['larga', 'larga', 'larga']);
    cobre(s, ps);
  });
});

describe('capa e visão geral', () => {
  it('divide o título em duas linhas parecidas', () => {
    expect(dividirTitulo('Gerar uma Nota Fiscal de Venda')).toEqual(['Gerar uma Nota', 'Fiscal de Venda']);
    expect(dividirTitulo('Caixa')).toEqual(['Caixa', '']);
  });

  it('pílulas: todas quando cabem, "+N" quando não', () => {
    expect(pilulas(['Abrir a emissão', 'Localizar a venda', 'Completar', 'Gravar'])).toEqual({ visiveis: ['Abrir a emissão', 'Localizar a venda', 'Completar', 'Gravar'], resto: 0 });
    const p = pilulas(Array.from({ length: 30 }, (_, i) => `Etapa número ${i}`));
    expect(p.visiveis.length + p.resto).toBe(30);
    expect(p.resto).toBeGreaterThan(0);
  });

  it('muitas etapas ocupam mais de um slide', () => {
    const etapas = (n: number) => plano(...Array.from({ length: n }, () => [passo('a')])).etapas;
    expect(visaoGeral(etapas(4)).grupos.map(g => g.length)).toEqual([4]);
    expect(visaoGeral(etapas(11)).grupos.map(g => g.length)).toEqual([8, 3]);
    expect(visaoGeral(etapas(30)).estilo).toBe('densa');
  });

  it('encurta no fim de uma palavra', () => expect(encurtar('um texto comprido demais', 16)).toBe('um texto…'));
});
