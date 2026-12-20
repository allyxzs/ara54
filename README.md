<div align="center">
  <img src="public/assets/ara54-logo.png" width="390" alt="ARA 54 logo" />
  <h1>ARA 54 — Real User Monitoring</h1>
  <p><strong>Veja a experiência que as pessoas realmente têm no seu site.</strong></p>
  <p>Core Web Vitals · geografia · dispositivos · saída rápida · ClickHouse</p>
  <img src="docs/dashboard-preview.svg" alt="Prévia do painel ARA 54" width="100%" />
</div>

## A experiência real, por região

O ARA 54 é um starter kit de RUM: um script pequeno, sem dependências, observa carregamentos reais e envia métricas para uma API de ingestão. O painel destaca diferenças por localização, dispositivo e navegador, além de apontar páginas com lentidão e uma aproximação de saída rápida.

### O que vem no projeto

- **Snippet vanilla** que registra LCP, CLS, INP, tempo de carregamento, dispositivo, navegador e tipo de conexão.
- **API Node.js** com validação, limites de payload, CORS configurável, normalização e envio em JSONEachRow.
- **ClickHouse** com tabela particionada por mês, ordenação para consultas RUM e retenção de 180 dias.
- **Painel responsivo** com tendência de Core Web Vitals, mapa de calor estilizado, páginas prioritárias e distribuição por dispositivo.
- **Modo local** que recebe eventos em memória quando ClickHouse não está configurado.

## Prévia do painel

![Painel de métricas RUM](docs/dashboard-preview.svg)

O painel traz dados demonstrativos para apresentar o produto. Ao iniciar a API, o cartão de visitas e os indicadores de saída rápida e carregamento passam a refletir os eventos recebidos no modo local; com ClickHouse configurado, o resumo consulta a janela recente da base.

## Arquitetura

```mermaid
flowchart LR
  A[Site monitorado] --> B[ara54.js]
  B --> C[API de ingestão Node.js]
  C --> D[ClickHouse]
  C --> E[Painel ARA 54]
```

## Início local

Requer Node.js 20 ou superior. O servidor usa apenas módulos nativos.

```bash
npm start
```

Abra `http://localhost:8787` para visualizar o painel. Para testar coleta no próprio site de demonstração, carregue `ara54.js` com `projectId: "demo-store"` e `endpoint: "http://localhost:8787"` na página monitorada.

### ClickHouse

Copie `.env.example` para `.env`, ajuste as variáveis de conexão e execute `clickhouse/schema.sql` no servidor ClickHouse. A API envia cada evento à tabela `ara54.rum_events`; sem conexão configurada, os dados ficam apenas na memória do processo e se perdem quando ele reinicia.

### Usar o snippet em um site

Defina `window.ARA54` antes de carregar o script:

```html
<script>
  window.ARA54 = {
    projectId: "minha-loja",
    endpoint: "https://rum.exemplo.com"
  };
</script>
<script defer src="https://rum.exemplo.com/ara54.js"></script>
```

Configure `ALLOWED_ORIGINS` com as origens dos sites monitorados. Para preencher país e região, configure um proxy confiável para enviar os cabeçalhos indicados em `.env.example`; o coletor não armazena endereços IP.

## Como interpretar saída rápida

Uma sessão é marcada como saída rápida quando ocorre o evento de saída com menos de 10 segundos de atividade estimada. É um **sinal de diagnóstico**, não prova de abandono: a pessoa pode ter encontrado o que precisava rapidamente. Para calcular conversão ou abandono de funil, conecte eventos de negócio próprios e compare coortes com controles adequados.

## Privacidade e limites

- Nenhum endereço IP, texto digitado, conteúdo da página ou identificador persistente é enviado pelo snippet.
- O identificador de sessão é aleatório e guardado apenas em `sessionStorage`.
- País e região vêm de cabeçalhos do proxy confiável; sem eles aparecem como desconhecidos.
- O snippet depende do suporte a `PerformanceObserver` para cada métrica e ignora recursos não suportados.
- Não há autenticação ou isolamento multi-tenant na API inicial. Use um gateway autenticado e configure limites antes de expor a ingestão à internet.

## Testes

Testes da API de ingestão em modo local (coleta e resumo, teto de payload, CORS fechado por padrão e travessia de caminho), sem ClickHouse:

```bash
npm test
```

## Licença

MIT. Consulte [`LICENSE`](LICENSE).

## Estrutura

```text
ara54/
├── clickhouse/schema.sql
├── docs/dashboard-preview.svg
├── public/
│   ├── ara54.js
│   ├── assets/ara54-logo.png
│   ├── index.html
│   └── styles.css
└── src/server.js
```

<div align="center"><sub>ARA 54 · Métricas reais para decisões melhores.</sub></div>
