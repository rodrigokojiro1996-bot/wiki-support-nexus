import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api';
import Documento from '../componentes/Documento';
import type { Manual } from '../tipos';

/** Versão só do documento, aberta pelo gerador de PDF do backend. `data-pronto`: slides paginados, com fontes e prints. */
export default function ManualImpressao() {
  const { codigo = '' } = useParams();
  const [manual, setManual] = useState<Manual | null>(null);
  const [pronto, setPronto] = useState(false);
  useEffect(() => {
    document.documentElement.classList.add('modo-pdf');
    api.manual(codigo).then(setManual);
    return () => document.documentElement.classList.remove('modo-pdf');
  }, [codigo]);
  const terminou = useCallback(() => setPronto(true), []);
  if (!manual) return null;
  return <div data-pronto={pronto ? '' : undefined}><Documento manual={manual} aoTerminar={terminou} /></div>;
}
