# Robô de teste do Caixa: 2 aparelhos usando o app de verdade, mesmo Firebase (simulado), com atraso de rede.
import json, re, random, sys, time
from playwright.sync_api import sync_playwright
PORTA = sys.argv[1] if len(sys.argv) > 1 else '8766'
URL = f'http://localhost:{PORTA}/index.html'
SEED = {'zlmotos/u1/dados/zlmotos_2026': {'dados': {'11': {'entradas': [
  {'_id': 'e0', 'desc': 'Inicial', 'valor': '100', 'data': '2026-12-01', 'formaPgto': 'PIX'}], 'variaveis': [], 'fixos': [], 'obs': ''}}}}
HELP = r"""
window.R = {
  async mod() { this.cx = this.cx || await import('/js/telas/caixa.js'); this.dd = this.dd || await import('/js/dados.js'); },
  async add(desc, valor) { await this.mod(); this.cx.acoes['novo-lanc']({ dataset: { tipo: 'entrada' } });
    const m = document.querySelector('.modal'); m.querySelector('[name=desc]').value = desc; m.querySelector('[name=valor]').value = valor;
    m.querySelector('[name=data]').value = '2026-12-05'; m.querySelector('[name=formaPgto]').value = 'PIX'; this.cx.acoes['salvar-lanc'](); },
  ref(desc) { window.zlDesenhar && window.zlDesenhar(); const el = [...document.querySelectorAll('.lista [data-acao="editar-lanc"]')].find(e => e.querySelector('.titulo') && e.querySelector('.titulo').innerText.trim() === desc); return el ? el.dataset.ref : null; },
  async abrir(desc) { await this.mod(); const r = this.ref(desc); if (!r) return false; this.cx.acoes['editar-lanc']({ dataset: { ref: r } }); return true; },
  async salvarValor(valor) { const m = document.querySelector('.modal'); if (!m) return; m.querySelector('[name=valor]').value = valor; this.cx.acoes['salvar-lanc'](); },
  async editar(desc, valor) { if (await this.abrir(desc)) await this.salvarValor(valor); },
  async excluir(desc) { if (!(await this.abrir(desc))) return false; this.cx.acoes['excluir-lanc'](); await new Promise(r => setTimeout(r, 50));
    const b = document.querySelector('[data-r="1"]') || [...document.querySelectorAll('.modal button')].find(x => /Excluir/.test(x.innerText) && !x.dataset.acao); if (b) b.click(); return true; },
  local() { return this.dd.S.dados[11].entradas.map(x => x.desc + '=' + x.valor); },
};
"""
def abrir(ctx):
    pg = ctx.new_page(); erros = []
    pg.on('pageerror', lambda e: erros.append(str(e)))
    def rota(route):
        u = route.request.url; mm = re.search(r'firebasejs/[\d.]+/(firebase-\w+\.js)', u)
        if mm: return route.fulfill(path='testes/stub/' + mm.group(1), content_type='application/javascript')
        return route.continue_() if u.startswith('http://localhost') else route.abort()
    pg.route('**/*', rota); pg.add_init_script('window.__store=' + json.dumps(SEED))
    pg.goto(URL); pg.wait_for_timeout(2500); pg.evaluate("window.zlIr('caixa')"); pg.evaluate(HELP); pg.evaluate('R.mod()')
    return pg, erros
def servidor(pg):
    d = pg.evaluate("(()=>{const v=localStorage.getItem('srv:zlmotos/u1/dados/zlmotos_2026'); return v?JSON.parse(v):window.__store['zlmotos/u1/dados/zlmotos_2026']})()")
    return [x['desc'] + '=' + str(x['valor']) for x in d['dados']['11']['entradas']]

def cenario(nome, passos, esperado):
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context()
        A, eA = abrir(ctx); B, eB = abrir(ctx)
        try: passos(A, B)
        except Exception as e: eA.append('passo: ' + str(e).splitlines()[0][:160])
        A.wait_for_timeout(3500)
        srv = servidor(A); la, lb = A.evaluate('R.local()'), B.evaluate('R.local()')
        b.close()
    falta = [e for e in esperado if e not in srv]; sobra = [s for s in srv if s not in esperado]
    dup = sorted({s for s in srv if srv.count(s) > 1})
    ok = not falta and not sobra and not dup and sorted(la) == sorted(srv) == sorted(lb)
    print(('PASSOU ' if ok else 'FALHOU ') + nome)
    if not ok: print('   servidor:', srv, '\n   esperado:', esperado, '\n   aparelho A vê:', la, '\n   aparelho B vê:', lb)
    if eA or eB: print('   erros js:', eA + eB)
    return ok

res = []
# 1) Lançamentos em sequência, com folga
res.append(cenario('1. A lança, depois B lança (com folga)', lambda A, B: (A.evaluate("R.add('Revisão A', 200)"), A.wait_for_timeout(2000), B.evaluate("R.add('Óleo B', 90)")),
  ['Inicial=100', 'Revisão A=200', 'Óleo B=90']))
# 2) Os dois lançam quase juntos (B salva enquanto A ainda está "salvando")
res.append(cenario('2. A e B lançam quase juntos', lambda A, B: (B.evaluate("R.add('Óleo B', 90)"), B.wait_for_timeout(450), A.evaluate("R.add('Revisão A', 200)")),
  ['Inicial=100', 'Revisão A=200', 'Óleo B=90']))
# 3) A abre um lançamento para editar; B apaga outro lançamento antes; A salva
def c3(A, B):
    A.evaluate("R.add('Peça X', 50)"); A.wait_for_timeout(1500)
    A.evaluate("R.abrir('Peça X')"); B.evaluate("R.excluir('Inicial')"); B.wait_for_timeout(1500); A.evaluate("R.salvarValor(55)")
res.append(cenario('3. A edita enquanto B apaga outro', c3, ['Peça X=55']))
# 4) A lança duas vezes seguidas rapidamente enquanto B também lança
def c4(A, B):
    A.evaluate("R.add('A1', 10)"); B.wait_for_timeout(300); B.evaluate("R.add('B1', 20)"); A.wait_for_timeout(400); A.evaluate("R.add('A2', 30)"); B.wait_for_timeout(200); B.evaluate("R.add('B2', 40)")
res.append(cenario('4. Vários lançamentos cruzados', c4, ['Inicial=100', 'A1=10', 'B1=20', 'A2=30', 'B2=40']))
# 6) A edita um valor; depois B lança outra coisa (B tinha a versão antiga do item)
def c6(A, B):
    A.evaluate("R.add('Moto Y', 300)"); A.wait_for_timeout(1500)
    A.evaluate("R.editar('Moto Y', 350)"); A.wait_for_timeout(200); B.evaluate("R.add('Pneu', 120)")
res.append(cenario('6. A edita e logo depois B lança outra coisa', c6, ['Inicial=100', 'Moto Y=350', 'Pneu=120']))
# 7) Os dois apagam e lançam ao mesmo tempo
def c7(A, B):
    A.evaluate("R.add('P1', 11)"); A.evaluate("R.add('P2', 22)"); A.wait_for_timeout(1500)
    A.evaluate("R.excluir('P1')"); B.evaluate("R.add('P3', 33)"); A.wait_for_timeout(300); B.evaluate("R.excluir('P2')"); A.evaluate("R.add('P4', 44)")
res.append(cenario('7. Apagar e lançar ao mesmo tempo nos dois', c7, ['Inicial=100', 'P3=33', 'P4=44']))
# 5) Robô aleatório: 2 aparelhos, 24 lançamentos em ritmo de caixa movimentado
random.seed(int(sys.argv[2]) if len(sys.argv) > 2 else 7)
plano = [(random.choice('AB'), f'L{i}', random.randint(10, 500), random.randint(150, 900)) for i in range(24)]
def c5(A, B):
    for dev, d, v, w in plano: (A if dev == 'A' else B).evaluate(f"R.add('{d}', {v})"); A.wait_for_timeout(w)
res.append(cenario('5. Robô aleatório (24 lançamentos, 2 aparelhos)', c5, ['Inicial=100'] + [f'{d}={v}' for _, d, v, _ in plano]))
print(f'\nRESULTADO: {sum(res)} de {len(res)} cenários passaram')
