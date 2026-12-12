# Estúdio DJ-VULCÃO para PC

O código do estúdio é público. O GitHub Pages publica apenas a entrada. A prévia hospedada usa autenticação Google verificada no servidor antes de entregar os arquivos do app. Nenhum DJ set é transmitido, sincronizado com plataformas de live ou enviado ao Supabase. A integração futura com serviços de backend não está habilitada neste código.

O app analisa e toca WAV/MP3 localmente e usa IndexedDB para guardar importações no navegador. A biblioteca em SQLite e a restauração em disco são experimentos locais, opt-in e limitados a loopback, não fazem parte da prévia hospedada.

No PC, com Node.js 22.18+ (ou outro intervalo listado no package.json): `npm ci`, `npm run build`, `npm start`. Para gerar artefatos estáticos localmente: `npx nuxt generate`. Não copiar `.output/public` para GitHub Pages, artefatos de Actions ou Releases. A workflow pública só tem permissão para publicar a entrada.

Os WAVs de demonstração são sínteses locais de `tests/demos.py`. Os MP3s de teste foram sintetizados por `tests/make-public-fixtures.sh` com tons e imagens de cor lisa. Não incluem gravações ou capas de terceiros. A referência visual não acompanha o projeto. Não há alegação de paridade pixel a pixel ou aprovação com hardware real. Dependências conservam as próprias licenças. Este repositório não concede uma licença específica de redistribuição do código do projeto.

Opcional: `python3 tests/visual_audit.py --reference /caminho/referencia.png --candidate /caminho/captura.png`. O mapa JSON contém só 12 retângulos de coordenadas; não contém imagem nem valores de pixels. A referência precisa ser fornecida localmente. Esse teste não é executado no GitHub Pages.
