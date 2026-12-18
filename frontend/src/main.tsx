import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
// fontes da interface empacotadas no build: funcionam sem internet e não consultam o Google a cada acesso
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
// manual: mesmas medidas da Segoe UI, para o PDF sair igual no servidor Linux
import '@fontsource/selawik/400.css';
import '@fontsource/selawik/600.css';
import '@fontsource/selawik/700.css';
import './estilo/app.css';
import './estilo/documento.css';
import './estilo/fluido.css';
import Acesso from './componentes/Acesso';
import MapaSistema from './paginas/MapaSistema';
import { lerTema } from './tema';
import ManualPagina from './paginas/ManualPagina';
import ManualImpressao from './paginas/ManualImpressao';
import ManualEditor from './paginas/ManualEditor';
import Historico from './paginas/Historico';

// antes de desenhar a primeira tela: sem isso, quem usa o escuro veria um clarão branco ao abrir
document.documentElement.dataset.tema = lerTema();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Acesso>
        <Routes>
          <Route path="/" element={<MapaSistema />} />
          <Route path="/manuais/novo" element={<ManualEditor />} />
          <Route path="/manuais/:codigo" element={<ManualPagina />} />
          <Route path="/manuais/:codigo/editar" element={<ManualEditor />} />
          <Route path="/manuais/:codigo/imprimir" element={<ManualImpressao />} />
          <Route path="/historico" element={<Historico />} />
        </Routes>
      </Acesso>
    </BrowserRouter>
  </React.StrictMode>
);
