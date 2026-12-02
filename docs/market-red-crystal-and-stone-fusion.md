# Mercado com Cristal Vermelho + Forja de Stones

## Mercado

- Moeda `safira` removida da UI, do filtro e das RPCs.
- Nova moeda `redcrystal` (“Cristais Vermelhos”), saldo em `idle.items.cr_red`.
- Ouro e Cristal azul continuam.
- A oferta ativa em Safira existente em produção foi **cancelada e devolvida** ao vendedor; nenhuma custódia foi apagada.
- Vendas antigas em Safira que ainda não tinham pagamento passam a pagar em Cristal Vermelho.
- O servidor rejeita novas listagens em `safira`.
- A **Safira Verde** e a **Esfera de Safira** continuam existindo como itens de outros sistemas; apenas a moeda do Mercado foi trocada.

Migração: `supabase/migrations/20261202112635_market_red_crystal_currency.sql`.

## Forja de Stones

O botão **Forja** do menu agora abre esta forja; a aba **Fusão** do livro de missões (`QuestBookPanel`) continua como atalho para a mesma tela. A antiga Forja Mística foi removida da interface.

| Entrada | Custo |
|---|---|
| 10 Stones do mesmo elemento | `stone_grass`…`stone_dragon` |
| 5 Cristais Vermelhos | `cr_red` |
| 1 Cristal Roxo | `cr_purple` |
| Resultado | Outra Stone elemental aleatória |
| Sucesso | 60% |
| Falha | Consome stones e cristais, não entrega Stone |

Regras em `src/game/stoneFusion.ts`, com testes puros em `scripts/stoneFusion.test.mjs`. A forja consome tudo em uma única atualização de estado e tem guarda contra clique duplo.

O Cristal Roxo é o selo do MP50 e token da forja. Para a forja ser usável por todos, ele também cai como recurso normal no MP50 para qualquer conta (aprox. 2% por abate, já contando a escassez global). O contador `mainQuestSeals` é separado do item, então usar a cópia da mochila na forja não bloqueia a Main Quest.

## Observação de autoridade

A forja e o drop do selo usam o save do jogo, como as demais receitas de stones/ovos. O mercado é transacional e validado pelas RPCs. A forja não é uma nova prova server-side de combate; a Main Quest continua validando a captura pelo registro do save.
