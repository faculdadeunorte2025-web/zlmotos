# Robô de teste do Caixa

Abre o app de verdade em **dois aparelhos ao mesmo tempo** (duas abas de navegador), ligados a um
Firebase de mentira (pasta `stub/`) com atraso de rede, e faz lançamentos, edições e exclusões cruzadas.
No fim confere se o que ficou no "servidor" e na tela dos dois aparelhos é exatamente o esperado
(nada sumiu, nada duplicou, nenhuma edição foi desfeita). Não toca nos dados reais.

Cenários: lançar com folga; lançar quase junto; editar enquanto o outro apaga; vários lançamentos
cruzados; editar e o outro lançar logo depois; apagar e lançar ao mesmo tempo; e um robô aleatório
com 24 lançamentos em ritmo de caixa movimentado.

Como rodar (precisa de Python e Playwright: `pip install playwright && playwright install chromium`):

    # na pasta do projeto
    python3 -m http.server 8766 &
    python3 testes/robo-caixa.py 8766          # semente aleatória padrão
    python3 testes/robo-caixa.py 8766 21       # outra semente

Resultado em 10/12/2026: versão 7.7.2 → 1 de 7 cenários; versão 7.7.3 → 7 de 7.
