# Notas de arquitetura

## Evento de coleta

`POST /v1/collect` aceita um evento JSON ou `{ "events": [...] }` (até 20 por requisição, 16 KiB). O servidor descarta dimensões desconhecidas, limita strings e números e não recebe o IP para armazenamento.

Campos principais: `project_id`, `occurred_at`, `page_path`, `event_type`, `country`, `region`, `device`, `browser`, `connection`, `lcp_ms`, `cls`, `inp_ms`, `load_ms`, `session_id` e `engaged_ms`.

## Endpoints

| Rota | Uso |
|---|---|
| `GET /api/health` | Estado do processo e modo de armazenamento |
| `GET /api/summary?project=demo-store` | Resumo agregado dos dados recentes |
| `POST /v1/collect` | Ingestão de eventos RUM |

## Decisões

- O envio no browser usa `sendBeacon` quando disponível e `fetch` com `keepalive` como fallback.
- `pagehide`/`visibilitychange` registram tempo ativo aproximado. Este sinal não substitui conversão de negócio.
- O esquema ClickHouse mantém eventos por 180 dias. Ajuste TTL, particionamento e agregações conforme volume e política de retenção.
- Para volume alto, use filas/batching e materialized views; a primeira versão prioriza simplicidade e facilidade de inspeção.
