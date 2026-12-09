# Pacote único de Conhecimento

O código é entregue separadamente ao dono; somente seu hash SHA-256 fica na migration.
É **um uso global**, não um uso por conta. O primeiro resgate válido recebe, na Mochila:

| Item | Quantidade |
| --- | ---: |
| Fruta do Conhecimento comum (+20% XP por 1h ao usar) | 10 |
| Fibra | 30 |
| Stone Planta, Fogo, Água, Elétrica, Sombria e Dragão | 10 de cada |
| Ultra Ball | 99 |
| Master Ball existente | 2 |
| Esfera de Safira (item, não moeda Safira) | 400 |
| Ticket Ancestral | 4 |

As frutas são entregues como itens, sem ativar buffs automaticamente.
As Master Balls usam a captura garantida existente, preservando as restrições
anteriores de criaturas abissais/encontros que exigem outra bola.

## Resgate e segurança

- Reutiliza `private.global_reward_vouchers` e `public.redeem_global_reward_voucher(text,bigint)`.
- Não cria outra carteira, tabela de códigos ou sistema de inventário.
- Locks do save e do voucher, versão esperada obrigatória e baixa global atômica.
- Se qualquer item ultrapassar 999.999, recusa **todo** o pacote sem consumir o código.
- Usa a permissão transacional existente da Land para conceder as frutas, sem desativar guards.
- Confere o inventário realmente gravado pelos triggers antes de confirmar a entrega.
- O cliente valida os 12 IDs/quantidades e preserva ganhos/consumos concorrentes, Pokémon e XP.
- A tabela continua privada com RLS; `anon` não executa a RPC.
- Os vouchers anteriores de Tickets Ancestrais e VIP anual mantêm seu contrato.

Migration aplicada: `supabase/migrations/20261209223727_knowledge_bundle_global_voucher.sql`.
MD5 do SQL local e remoto: `2f45ebbe6e08f02533a0eb485ffb60cb`.

## Bulbasaur e Fibra

- Todas as tabelas de encontros de mato GBA (zonas 1–20) têm **1% de Bulbasaur**.
- Encontros só usam mapas/canteiros GBA já configurados; não adiciona spawn fora do mato.
- Mantém os níveis de cada zona, total de 100%, Rotas Continental e variantes Shiny existentes.
- A Fibra já tinha chance baixa e foi preservada: `0,10 × 0,35 = 3,5%`
  por Bulbasaur/Ivysaur, incluindo Shiny; uma unidade cai no chão para coleta.
- Venusaur continua com 5,25% de chance efetiva. O guia da Land informa o local e o drop.

## Validação e publicação

- `node --test --test-concurrency=1 scripts/knowledgeRewardVoucher.test.mjs scripts/landLive.test.mjs scripts/nissanKlowGrass.test.mjs scripts/grassHunt.test.mjs scripts/blackMiticLab.test.mjs scripts/blackMiticLabUi.test.mjs`
- Typecheck isolado de `src/game/knowledgeRewardVoucher.ts` e análise sintática dos arquivos TS/TSX alterados.
- `scripts/knowledgeRewardVoucher.integration.sql` passou no PostgreSQL remoto com contas e
  códigos **sintéticos**, sempre em `ROLLBACK`: pacote completo/aditivo, falhas sem consumo,
  versão nula/stale, rollback, replay na mesma/outra conta, progresso, permissões e vouchers antigos.
- Após o teste: código real ainda não resgatado; sete vouchers globais ao todo,
  nenhum voucher sintético e nenhuma permissão transacional sobrando.
- Build completo não foi executado nesta etapa: máquina com menos de 300 MB de disco
  livre e pouca memória disponível. Não remover arquivos do usuário para contornar isso.
- É necessário **Publicar no Lovable e recarregar o jogo** para receber o novo fluxo
  de resgate, os encontros e o guia atualizados.

## Auditoria do projeto (preexistente, sem mudança nesta tarefa)

Segurança, desempenho e saúde foram verificados antes/depois da migration, com os
mesmos alertas e contagens. Não ampliar esta alteração para corrigir configurações alheias.

- 5 funções `SECURITY DEFINER` executáveis por `anon`:
  [recomendação](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable).
- 86 funções `SECURITY DEFINER` executáveis por usuários autenticados (inclui APIs intencionais):
  [revisar autorização](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable).
- Proteção de senhas vazadas desabilitada:
  [configuração](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
- 18 políticas com avaliação de Auth por linha:
  [otimização RLS](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan).
- 1 índice duplicado:
  [recomendação](https://supabase.com/docs/guides/database/database-linter?lint=0009_duplicate_index).
- 1 função com `search_path` mutável:
  [recomendação](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable).
