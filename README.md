# Copenhaga — caderno de férias

Pequena aplicação web para planear as férias de inverno em Copenhaga (30 de dezembro de 2026 a 3 de janeiro de 2027). Interface em português europeu, uso pessoal, sem autenticação e sem base de dados: tudo fica guardado num ficheiro JSON local.

## Funcionalidades

- **Sugestões** — guarda lugares por categoria (atração, museu, restaurante, café, parque, mercado, etc.) e filtra por categoria ou zona. Adiciona lugares colando um link do Google Maps (longo ou curto), coordenadas ou procurando pelo nome; nome, categoria, zona, coordenadas e imagem são preenchidos automaticamente.
- **Roteiro** — organiza os 5 dias das férias (30 dez – 3 jan, com etiquetas de Véspera de Ano Novo e Ano Novo). Adiciona sugestões guardadas ou atividades livres, com hora e notas.
- **Mapa** — mapa interativo (Leaflet + OpenStreetMap) com marcadores por categoria, popups, lista lateral e marcadores arrastáveis para corrigir localizações.

## Requisitos

- Node.js 18 ou superior (testado com Node 20)
- Ligação à internet para procurar lugares, obter imagens, carregar o mapa e as fontes

## Instalação e execução

```bash
npm install
npm start
```

O `package-lock.json` não é versionado: é gerado automaticamente na tua máquina no primeiro `npm install`.

Abre http://localhost:3000 no browser. Para usar outra porta: `PORT=4000 npm start`. Em desenvolvimento, `npm run dev` reinicia o servidor automaticamente.

## Dados

O estado da aplicação (lugares e roteiro) fica em `data/holiday.json`, um ficheiro legível e versionado no git. As alterações feitas na interface são guardadas automaticamente.

- O repositório inclui sugestões iniciais em `data/holiday.json`; podes removê-las ou editá-las na própria aplicação.
- `npm run seed -- --force` substitui os lugares pelas 11 sugestões iniciais e limpa o roteiro (usa os serviços online, demora alguns segundos).
- `npm run refresh-images` procura imagens em falta para os lugares existentes (e guarda o website quando o encontra). `npm run refresh-images -- --force` volta a procurar imagens para todos os lugares.

Cada lugar tem os campos: nome, categoria, zona/bairro, cidade, endereço, latitude, longitude, imagem, website, notas e link original do Google Maps (quando aplicável). Apagar um lugar remove também os itens do roteiro associados a ele.

### Imagem dos lugares

A imagem é descoberta por esta ordem: tags do OpenStreetMap (Wikipedia, Wikidata, Wikimedia Commons, `image`) → pesquisa de ficheiros na Wikimedia Commons pelo nome do lugar → website oficial do lugar (meta `og:image`/`twitter:image`, imagens da página ou fundos CSS). Se nada for encontrado, fica um marcador visual com o ícone da categoria.

No formulário de edição podes indicar um **website**; se o campo da imagem estiver vazio ao guardar, a aplicação tenta obter uma imagem a partir desse website. Também podes colar um link de imagem diretamente.

## Estrutura do projeto

```
server.js               Servidor Express: API REST, validação e ficheiros estáticos
src/config.js           Dias das férias, categorias e configuração do mapa
src/store.js            Leitura/escrita atómica de data/holiday.json
src/lookup.js           Links do Google Maps, Nominatim e descoberta de imagens
scripts/seed.js         Sugestões iniciais
scripts/refresh-images.js  Preencher imagens em falta
data/holiday.json       Dados guardados
public/                 Interface (HTML, CSS e módulos ES sem build)
AGENTS.md               Resumo técnico detalhado para agentes de IA
```

## API

- `GET /api/holiday` — lugares, roteiro e configuração
- `POST /api/resolve` — resolve um link, coordenadas ou nome de lugar
- `POST /api/places`, `PATCH /api/places/:id`, `DELETE /api/places/:id`
- `POST /api/itinerary`, `PATCH /api/itinerary/:id`, `DELETE /api/itinerary/:id`

Os detalhes dos campos, regras de validação e pipeline de descoberta estão descritos em `AGENTS.md`.

## Limitações

- Aplicação pessoal para correr localmente; não tem autenticação nem controlo de acessos.
- A pesquisa usa serviços públicos (OpenStreetMap/Nominatim, Wikimedia e os websites dos lugares); podem falhar ou limitar pedidos temporariamente. Nesses casos o lugar é adicionado na mesma, sem imagem.
- As imagens são carregadas diretamente dos sites de origem; alguns sites podem bloquear esse carregamento — nesse caso usa o campo do link da imagem.
- O projeto não tem testes automatizados nem linter configurados.
