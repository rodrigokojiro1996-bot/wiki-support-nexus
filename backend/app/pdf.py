"""Gera o PDF do manual abrindo a versão de impressão do frontend num navegador headless: um slide de 1920x1080 por página.

Usa o Microsoft Edge já instalado (channel="msedge"), então não é preciso baixar o Chromium.
Capa, títulos e data de alteração fazem parte dos slides: o gerador não acrescenta cabeçalho nem rodapé.
"""
from urllib.parse import quote  # noqa: F401  (reexportado para as rotas)

from playwright.sync_api import sync_playwright

from .config import FRONTEND, PDF_CANAL
from .servicos.sessoes import COOKIE as COOKIE_SESSAO

LARGURA, ALTURA = 1920, 1080  # o mesmo tamanho do @page em documento.css


def gerar(codigo: str, sessao: str | None = None) -> bytes:
    """`sessao`: token de uma sessão temporária quando o login Microsoft está ligado (a página de impressão lê a API)."""
    with sync_playwright() as p:
        # --disable-dev-shm-usage: fora do docker-compose (shm_size) o /dev/shm do contêiner tem só 64 MB e o
        # Chromium quebra em PDFs grandes; com a opção ele usa /tmp. No Windows (Edge) não muda nada.
        nav = p.chromium.launch(channel=PDF_CANAL, args=["--disable-dev-shm-usage"])
        try:
            contexto = nav.new_context(viewport={"width": LARGURA, "height": ALTURA})
            if sessao:
                contexto.add_cookies([{"name": COOKIE_SESSAO, "value": sessao, "url": FRONTEND, "httpOnly": True}])
            pag = contexto.new_page()
            pag.goto(f"{FRONTEND}/manuais/{quote(codigo)}/imprimir", wait_until="networkidle")
            pag.wait_for_selector("[data-pronto]", timeout=15000)  # slides divididos, com as fontes e os prints
            pag.emulate_media(media="print")
            return pag.pdf(width=f"{LARGURA}px", height=f"{ALTURA}px", print_background=True, prefer_css_page_size=True,
                           margin={"top": "0", "bottom": "0", "left": "0", "right": "0"})
        finally:
            nav.close()
