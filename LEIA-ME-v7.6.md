# ZL Motos v7.6 — Agenda com notificações

- **Nova tela Agenda** (menu lateral e barra do celular): semana com a quantidade de horários por dia,
  lista do dia escolhido e os próximos 14 dias. Indicadores de hoje, amanhã, até domingo e esperando confirmação.
- **Novo agendamento:** cliente (busca nos clientes cadastrados e preenche telefone, moto e placa), serviço,
  data, hora, observação e quando avisar (sem aviso, na hora, 15 min, 30 min, 1 h, 2 h ou 1 dia antes).
  Avisa se já tem alguém no mesmo horário.
- **Situação:** Agendado, Confirmado, Concluído, Faltou, Cancelado. Botão rápido "Confirmar" (antes do horário)
  e "Concluir" (depois do horário).
- **WhatsApp:** botão em cada agendamento com a mensagem pronta (pedido de confirmação, lembrete, ou "é hoje").
- **Fazer orçamento** direto do agendamento.
- **Notificações:** ative na Agenda ou em Ajustes, em cada aparelho. Avisa no tempo escolhido em cada
  agendamento e manda um resumo da agenda do dia às 7h. Tocar na notificação abre a Agenda.
  - **Com o app aberto** (ou minimizado): o próprio app avisa.
  - **Com o app fechado:** o robô `lembretes/enviar.mjs` roda no GitHub Actions a cada 5 minutos e manda por Web Push.
    Precisa dos 3 segredos abaixo. O GitHub às vezes atrasa a execução alguns minutos.
  - No iPhone só funciona com o app adicionado à Tela de Início (iOS 16.4 ou mais novo).
- **Também:** aviso "agendamentos hoje" na tela Início, botão "Agendar" no Início e na ficha do cliente,
  contador no menu, agendamentos na busca (Ctrl+K).

## Dados
Usa o mesmo documento do módulo antigo: `zlmotos/{usuário}/dados/agendamentos_lista` → `{ lista: [...] }`.
Os agendamentos antigos voltam a aparecer. Os campos antigos `horariosBloqueados` e `listaEspera` são preservados.

## Arquivos
Novos: `js/telas/agenda.js`, `js/notificacoes.js`, `sw.js` (service worker, só para notificações, sem cache), `manifest.webmanifest`, `icone.png`, `icone-512.png`, `icone-apple.png`, `lembretes/`, `.github/workflows/lembretes.yml`.
Alterados: `js/main.js`, `js/dados.js`, `js/util.js`, `js/telas/inicio.js`, `js/telas/clientes.js`,
`js/telas/busca.js`, `js/telas/ajustes.js`, `css/app.css`, `index.html` (7.6.0).
`sw.js`, `manifest.webmanifest` e os ícones precisam ficar na raiz, ao lado do `index.html`.

## Robô de lembretes (notificação com o app fechado)
Arquivos: `.github/workflows/lembretes.yml` e a pasta `lembretes/`. Roda no GitHub Actions a cada 5 minutos.

- **Segredos do GitHub:** `VAPID_PUBLICA` e `VAPID_PRIVADA` (já cadastrados).
- **Acesso ao Firebase sem chave:** o GitHub prova ao Google que é este repositório e o Google libera a conta
  `lembretes-robo@zl-motos.iam.gserviceaccount.com` (papel "Cloud Datastore User"), pelo pool `github` /
  provedor `zlmotos` (Workload Identity Federation, criado no Cloud Shell em 04/12/2026). Não existe arquivo de chave.
- Para testar: aba **Actions → Lembretes da agenda → Run workflow**.
- O GitHub desliga tarefas agendadas depois de 60 dias sem commit; se parar, clique em "Enable workflow" em Actions.

Dados no Firebase: `zlmotos/{usuário}/push/{aparelho}` (aparelhos inscritos), `dados/push_enviados` e `dados/push_status`.

# v7.6.1 — Filtro por categoria no Caixa
- Seletor de categoria ao lado de Todos / Entradas / Saídas / Fixas (com o total de cada categoria no mês).
- Resumo do que está filtrado: quantidade, entradas, saídas, saldo e botão "Limpar filtro".
- Novo quadro "Saídas por categoria" com barras e porcentagem; tocar numa categoria filtra a lista.

# v7.7.3 — Correção de lançamentos sumindo (achado pelo robô de teste)
Problemas encontrados com dois aparelhos usando o Caixa ao mesmo tempo:
1. **Lançamento sumia** quando outro aparelho gravava enquanto este esperava para salvar: a "base" era
   atualizada por avisos do servidor que a tela ignorava. Agora a base só muda quando a tela adota o que chegou,
   e o que chega durante uma gravação é juntado depois dela.
2. **Gravações simultâneas** se apagavam: agora ler, juntar e gravar é uma transação do Firebase.
3. **Edição feita em outro aparelho era desfeita** quando este salvava qualquer coisa: a junção dava preferência
   à versão local mesmo sem ter mexido no item. Agora vale a versão editada.
4. **Editar/excluir pela posição na lista** pegava o item errado (ou travava) se outro aparelho apagasse algo:
   agora o lançamento é achado pela identidade (`_id`).
Robô: pasta `testes/` (antes 1 de 7 cenários, depois 7 de 7).
