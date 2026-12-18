export type Modulo = {
  id: string; nome: string; banco: string | null; catalogo_em: string | null; catalogo_resumo: string | null;
  exemplo: boolean; // mostra o sistema fictício versionado, e não o banco real coletado
};

/** GET /api/manuais: a lista, sem o conteúdo */
export type ManualResumo = { codigo: string; titulo: string; subtitulo: string; versao: string; modulo: string; menu: string | null; tipo: TipoManual; atualizado_em: string };

export type MenuNo = {
  id: string; titulo: string; atalho: string | null; tela_codigo: string | null;
  desabilitado: boolean; submenu: boolean; n_tabelas: number; n_manuais: number; itens: MenuNo[];
};

export type Passo = { id: string; titulo: string; atalho: string | null };

export type EstadoRelacao = 'confirmada' | 'documentada' | 'sugerida' | 'descartada';

export type Relacao = {
  id: string; origem: string; destino: string; colunas: [string, string][];
  estado: EstadoRelacao; regra: string | null; motivo: string | null;
  equipe?: boolean; // ligada à mão pela equipe no diagrama (não veio do catálogo)
  por: string | null; em: string | null; // quem validou/descartou e quando
  nota?: NotaRelacao; // informativo de incidentes (o post-it em cima da linha no diagrama)
};

/** posicao: onde o post-it fica ao longo da linha, de 0 (lado N) a 1 (lado 1) */
export type NotaRelacao = { texto: string; posicao: number; por: string; em: string };

/** duas colunas que a equipe ligou no diagrama: origem = lado N (chave estrangeira), destino = lado 1 */
export type NovaRelacao = { origem: string; coluna_origem: string; destino: string; coluna_destino: string; observacao?: string };

export type MenuFicha = {
  id: string; modulo: string; titulo: string; atalho: string | null; tela_codigo: string | null; desabilitado: boolean;
  banco: string; caminho: Passo[];
  tabelas: { tabela: string; origem: 'sugerido' | 'equipe'; por: string; em: string | null; engine: string | null; linhas: number | null; existe: number }[];
  relacoes: Relacao[];
  manuais: { codigo: string; titulo: string; subtitulo: string; versao: string; tipo: TipoManual; atualizado_em: string }[];
  filhos: Passo[];
};

export type Bloco =
  | { tipo: 'passo'; texto: string; rotulo?: string }
  | { tipo: 'obs'; texto: string }
  | { tipo: 'nota'; texto: string }
  | { tipo: 'texto'; texto: string }
  | { tipo: 'subtitulo'; texto: string }
  | { tipo: 'sql'; texto: string }
  | { tipo: 'imagem'; arquivo: string; legenda: string };

export type Manual = {
  codigo: string; titulo: string; subtitulo: string; versao: string; modulo: string; modulo_nome: string;
  menu: string | null; caminho: Passo[]; tabelas: string[]; fontes: string[]; atualizado_em: string;
  secoes: { titulo: string; blocos: Bloco[] }[];
  por?: string;
  alterado_em?: string | null; // quando alguém salvou pelo editor, hora de Brasília: "AAAA-MM-DD HH:MM:SS"
  tipo?: TipoManual;
  relacionados?: { codigo: string; titulo: string; tipo: TipoManual }[]; // os outros manuais da mesma tela
  suporte_whatsapp?: string; // telefone do slide de fechamento (NEXUS_SUPORTE_WHATSAPP); vazio = só os logos
};

/** trecho do manual da tela ligado a uma tabela (selecionado no painel ao lado do diagrama); secao 1.., bloco 0.. */
// uma linha por bloco do manual; as partes da mesma seleção têm o mesmo grupo (o id da primeira)
export type TrechoManual = { id: number; grupo: number | null; tabela: string; secao: number; bloco: number; texto: string; versao: string; por: string; em: string };
export type ParteTrecho = { secao: number; bloco: number; texto: string };

/** processo = o manual da tela (passo a passo e funcionalidades, um por tela); chamado = chamado frequente da tela */
export type TipoManual = 'processo' | 'chamado';
export const ROTULO_TIPO: Record<TipoManual, string> = { processo: 'Manual da tela', chamado: 'Chamado frequente' };

export type ManualEntrada = Pick<Manual, 'titulo' | 'subtitulo' | 'modulo' | 'secoes'> & { menu: string | null; fontes?: string[]; tipo?: TipoManual };

/** POST /api/manuais/importar: documento convertido, ainda não salvo (os prints ficam em rascunho) */
export type Rascunho = Pick<Manual, 'titulo' | 'subtitulo' | 'secoes' | 'tabelas' | 'fontes'> & { avisos: string[] };

export type Catalogo = { banco: string; tabelas: { nome: string; engine: string; linhas: number | null }[]; relacoes: Relacao[] };
