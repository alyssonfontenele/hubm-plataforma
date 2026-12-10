# Smoke do Portal do Parceiro v2 contra o TESTE do Cerne (J1371)

Fora do deploy: esta pasta não entra na `main`. Roda de uma máquina que alcance o TESTE do Cerne.

## Variáveis (só no terminal, nunca em arquivo)
| Variável | Valor |
|---|---|
| `SMOKE_SUPABASE_URL` | `https://yhrwnsryxxgkuykobytc.supabase.co` (branch `portal-mowig`, o que o TESTE do Cerne aceita) |
| `SMOKE_SUPABASE_ANON_KEY` | chave publishable do branch |
| `SMOKE_SUPABASE_SERVICE_ROLE_KEY` | service role do branch (só para criar/apagar o lojista descartável) |
| `SMOKE_CERNE_URL` | `https://mowig-api-teste-596192369800.southamerica-east1.run.app` |

## Ordem
1. `node ops/smoke-portal/smoke-api.mjs criar` → imprime `sub` e `email` do lojista descartável.
2. Torre do Cerne concede o vínculo GESTOR desse `sub` a um cliente de TESTE, com envios liberados para a loja.
3. `node ops/smoke-portal/smoke-api.mjs rodar` → rotas lidas, envio com coringa (código, arquivo, padrão, confirmar)
   e campos proibidos mandados à mão (têm de dar 400). Termina com `RESULTADO: VERDE` ou `VERMELHO`.
4. `npx playwright test -c ops/smoke-portal/playwright.smoke.config.ts` → telas (login, Início, Pedido, Cobranças,
   Envios, Usuário), capturas em `test-results/smoke-portal`.
5. `node ops/smoke-portal/smoke-api.mjs limpar` → apaga só o lojista `smoke-lojista-*@example.com`; Torre do Cerne revoga o vínculo.
