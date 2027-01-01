# Acervo — consulta estática

Este repositório contém a interface publicada em `https://matheusgregorio.github.io/`, na raiz. A branch `main` é a origem do GitHub Pages. Os arquivos Next.js já compilados estão em `_next/`; `api/items/index.html` é um catálogo JSON estático e `api/items/<id>` contém os detalhes existentes. O projeto .NET/Next.js de desenvolvimento está em `matheusgregorio/theology-os`, mas seu backend não roda no GitHub Pages.

## Correção dos filtros

O bundle consulta `/api/items?category=...&q=...`, como se houvesse uma API dinâmica. O Pages devolve o mesmo arquivo para qualquer query string. `static-search.js`, carregado antes dos bundles assíncronos, adapta apenas os GETs do catálogo na mesma origem. Nenhum bundle gerado ou arquivo de dados precisa ser reescrito.

- Categoria, palestrante, série, tema e livro: igualdade com normalização de acentos, caixa e espaços.
- Passagem: trecho da passagem ou das referências, normalizando espaços em `:` e `-`.
- Busca: todos os termos devem corresponder a prefixos de palavras nos metadados ou textos existentes (transcrição, revisão e análise). Combina-se com os filtros usando AND.
- Limpar filtros volta à lista completa. A ordem original do catálogo é preservada; esta adaptação não implementa o ranking BM25 ou os snippets dinâmicos do backend local.

Os detalhes são lidos somente quando uma busca precisa deles, depois dos filtros de metadados, com até quatro requisições simultâneas. O texto normalizado fica em memória até fechar/recarregar a página; não há novo índice persistente, cópia de acervo, serviço externo ou envio de texto. Uma primeira busca ampla pode demorar mais, pois precisa ler vários arquivos de detalhe. Cancelamento e erros usam os estados já existentes na interface. Pedidos de detalhes, áudio, importação e outras origens não são interceptados.

Se a exportação Next.js for refeita, preserve a inclusão de `static-search.js` antes dos scripts assíncronos em `index.html`, ou incorpore essa lógica na geração da versão estática. Não aplique esse adaptador à versão com backend .NET.

## Testes sem dados reais

Requer Node.js 20+.

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

Se houver Chromium instalado, use `CHROMIUM_PATH=/caminho/do/chromium npm run test:browser`.

A suíte de navegador abre o `index.html` e os bundles reais deste repositório por HTTP em loopback. O servidor de teste fornece apenas quatro registros sintéticos e ignora propositalmente query strings, reproduzindo o Pages. Não lê os arquivos reais em `api/`, não usa áudio e não executa importação. Cobre cada filtro, combinação de todos eles com busca, textos completos, ausência de resultados, reset, mudanças rápidas, contagem de pastas e larguras de 1440, 390 e 320 pixels.

Para reproduzir a falha anterior, rode `BASELINE=1 npm run test:browser`. Essa opção omite o adaptador na resposta HTML de teste; o primeiro filtro de categoria deve falhar porque os quatro itens continuam visíveis. Não altera o arquivo no disco.
