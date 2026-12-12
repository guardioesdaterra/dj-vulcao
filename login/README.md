# DJ-VULCÃO | Entrada da prévia

Este repositório contém somente a página de entrada e a Action do GitHub Pages. A prévia do estúdio, o áudio e os arquivos do aplicativo não são publicados neste repositório, em Releases, em artefatos do GitHub ou no GitHub Pages. A página pública tem somente um link para o login Google. A conta autorizada é verificada pelo servidor em separado antes de servir qualquer arquivo do estúdio. A biblioteca importada fica no navegador.

## Publicação da entrada

O endereço canônico de login está fixado no código; compare com o projeto protegido antes de publicar. Ative `Settings → Pages → Source: GitHub Actions`. A Action roda só por disparo manual na branch padrão e envia somente `index.html`, `access.css` e `.nojekyll` e `access.js`. Não configure credenciais neste repositório. Antes de disparar a Action, confirme que a página de login já funciona e que nenhum arquivo do estúdio é acessível sem sessão.
