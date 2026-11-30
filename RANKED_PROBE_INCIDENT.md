# Registro: conta de teste no ranking (30/11/2026)

## Origem e responsabilidade

`Probe1796056442858` (`569b6b6d-9deb-40f0-9b22-dbbbd5e355ea`) foi criada pelo
assistente para diagnosticar presença multiplayer. Não era um jogador invasor.
O assistente copiou um save real, com credenciais administrativas, para essa
conta de teste em produção. Isso foi um erro de isolamento do teste.

O nível 491 veio dessa cópia administrativa, não de progresso comprovado por
combates. O snapshot periódico do ranking incluiu a conta enquanto ela existia.
A exclusão da conta não limpou automaticamente `ranked_snapshot`, que não tem
chave estrangeira para `auth.users`; a leitura antiga mostrava a linha até o
próximo refresh.

Os logs consultados para essa conta (30/11, desde 16:30 UTC) mostram chamadas de
presença, sessão, perfil/save e jornada feitas durante o diagnóstico. Não foram
encontradas chamadas de compra, venda ou transferência nesse recorte. Logs HTTP
não substituem uma auditoria completa de integridade.

## Contenção verificada

- Removida a linha exata da conta de teste em `ranked_snapshot`.
- Conta, perfil, save, sessões e refresh tokens: zero registros.
- Nenhuma linha dessa conta nas tabelas de ranking atual ou legado.
- Não foi aplicado banimento de IP: bloquear a origem do teste poderia bloquear
  o próprio operador. Não há evidência de atacante externo nesse incidente.
- Nenhum save de jogador legítimo foi apagado para essa limpeza.

## Correção aplicada

`supabase/migrations/20261130181244_ranked_live_account_eligibility.sql`:

- A RPC de ranking verifica, na leitura, se cada conta ainda existe, não foi
  excluída e não está banida. Não espera o refresh de seis horas.
- `raw_app_meta_data.exclude_from_ranked = true`, controlado pelo servidor,
  exclui uma conta de teste na leitura e no próximo refresh.
- `user_metadata`, editável pelo usuário, não controla essa decisão.
- Conta excluída/banida também não consulta o ranking apenas com um JWT antigo.
- Sem leitura/escrita direta na tabela para clientes: apenas a RPC filtrada.
- Pontuações, ordenação do snapshot e cron de seis horas foram preservados.
- Não foram alterados os triggers ou funções de checkpoint da Fase 2.

Verificação remota: RPC autenticada retorna 323 linhas, nenhuma da conta Probe;
claim do UUID excluído retorna zero linhas. Testes PostgreSQL locais cobrem ban,
exclusão física/lógica, flag administrativa, metadados forjáveis, permissões,
idempotência da migration e preservação de score/horário.

## Limites da proteção atual / pendências

As permissões consultadas bloqueiam INSERT/UPDATE/DELETE diretos de clientes em
`game_saves`, `trainer_state`, `ranked_snapshot` e `ranked_leaderboard`.
Credenciais administrativas, por definição, não ficam sujeitas a essas
restrições de clientes; esse teste usou esse acesso.

Isso não torna a progressão totalmente autoritativa. A definição de
`enforce_game_save_caps()` lida no servidor usa teto absoluto e salto permitido
de 5.000 níveis por save, sem reconstruir a XP ganha em combate. O arquivo local
`phase2_checkpoint_persist_only.sql` prevê validações adicionais de primeiro
save, mas elas não aparecem na definição consultada. Esse ponto precisa de
revisão específica, sem aplicar o arquivo inteiro ou alterar economia às cegas.

Outros avisos encontrados pelos advisors, não corrigidos neste incidente:

- [Funções privilegiadas com EXECUTE anônimo](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable):
  cinco avisos; vários são funções de trigger. O aviso sozinho não comprova
  exploração.
- [search_path mutável](https://supabase.com/docs/guides/database/database-linter?lint=0011_function_search_path_mutable):
  `public.set_updated_at`.
- [Proteção contra senhas vazadas desativada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).
- [Funções privilegiadas acessíveis a autenticados](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable):
  exige revisão por operação; RPCs públicas intencionais precisam das checagens
  de autenticação/posse, não de revogação indiscriminada.

Próximos testes: banco local/descartável, fixtures sintéticas e sem copiar saves
reais nem criar contas competitivas em produção.
