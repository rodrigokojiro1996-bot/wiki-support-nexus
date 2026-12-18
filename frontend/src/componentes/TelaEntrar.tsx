import { mensagemErroLogin } from '../acesso';
import { sessao } from '../api';

/* Tela de entrar com a conta Microsoft, dividida como a capa do manual: branco com o título e o botão à esquerda,
   painel turquesa com os logos à direita (no celular, o painel vira uma faixa no alto). */

function MarcaMicrosoft() {
  return (
    <span className="entrar-ms" aria-hidden="true">
      <svg viewBox="0 0 21 21">
        <rect x="1" y="1" width="9" height="9" fill="#f25022" />
        <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
        <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
        <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
      </svg>
    </span>
  );
}

/** voltar: página para onde ir depois de entrar; erro: código de ?erro_login= quando a tentativa anterior falhou */
export default function TelaEntrar({ voltar, erro }: { voltar: string; erro?: string }) {
  return (
    <main className="entrar">
      <section className="entrar-corpo" aria-labelledby="entrar-titulo">
        <p className="eyebrow">Base de conhecimento do suporte</p>
        <div className="entrar-centro">
          <h1 id="entrar-titulo">Support <span>Nexus</span></h1>
          <p className="entrar-sub">Mapa vivo do sistema</p>
          {erro && <p className="entrar-erro" role="alert">{mensagemErroLogin(erro)}</p>}
          <a className="entrar-botao" href={sessao.urlEntrar(voltar)}>
            <MarcaMicrosoft />
            Entrar com a conta Microsoft
          </a>
          <p className="entrar-nota">Só contas <b>@farmaciasassociadas.com.br</b> têm acesso.</p>
        </div>
        <p className="entrar-rod">Suporte SPA</p>
      </section>
      <div className="entrar-painel">
        <img src="/marca/logo-associadas-branco.png" width="470" height="106" alt="Farmácias Associadas" />
        <i aria-hidden="true" />
        <img src="/marca/logo-spa.png" width="284" height="147" alt="SPA, Sistema Próprio Associadas" />
      </div>
    </main>
  );
}
