# ZL Motos v7.7 — Orçamento direto pro app do cliente

- **Ajustes → App do cliente:** liga este sistema ao app dos clientes (projeto Firebase `zl-motos-6a152`)
  com o mesmo e-mail e senha do **Balcão** do app. Vale para cada aparelho, uma vez.
- **Orçamentos:** com o app ligado, cada orçamento salvo ganha o botão **"Mandar pro app do cliente"**.
  - Cria (ou atualiza) a moto e o atendimento no app, com os itens à vista (peça e mão de obra em linhas separadas).
  - Abre o WhatsApp com a mensagem e o link do app do cliente. É só apertar Enviar.
  - O orçamento passa para **Enviado**.
  - **"Reenviar pro app"**: manda de novo depois de mudar o orçamento (o cliente aprova de novo).
- **Resposta do cliente volta sozinha:** quando o cliente aprova no app, o orçamento daqui vira **Aceito**;
  o que ele recusou sai dos itens e fica anotado em Observações. Se recusar tudo, vira **Recusado**.
- Fluxo da oficina: mecânico → sistema de comissão → "Enviar ao sistema principal" → aqui → "Mandar pro app do cliente".

## Arquivos
Novo: `js/appcliente.js` (carregado à parte, como o RS Socorro: se falhar, o resto do sistema segue normal).
Alterados: `js/main.js`, `js/telas/orcamentos.js`, `js/telas/ajustes.js`, `index.html` (7.7.0).
