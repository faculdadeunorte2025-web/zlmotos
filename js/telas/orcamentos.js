// Orçamentos: lista e formulário.
import { S, salvarOrcamento, excluirOrcamento, totalOrcamento, orcAceito, orcRecusado, salvarCliente, valoresItem, itemValido } from '../dados.js';
import { registrarLog } from '../firebase.js';
import { moeda, num, esc, hojeISO, somaDias, dataBR, diasDesde, gerarId, copia, abrirModal, fecharModal, confirmar, aviso, erro, icone, lerForm, linkWhats, soNumeros } from '../util.js';
import { orcamentoPDF, podeCompartilharArquivo } from '../pdf.js';
import { cartaoOrc, linhaCartao, linhaPix, resumoOrc, pctBR, noCartao } from '../cartao.js';
import { caixaNotaHTML, acoesNota } from '../nfse.js';
import { FORMAS } from '../util.js';
// App do cliente: o módulo é carregado à parte pelo main.js (window.zlAppCliente); se não carregar, o resto funciona igual
const ac = () => window.zlAppCliente || null;
const appOk = () => !!(ac() && ac().APP.estado === 'ok');
const atendimentoDo = id => (ac() ? ac().atendimentoDo(id) : null);

const STATUS = {
  pendente: { nome: 'Pendente' },
  enviado:  { nome: 'Enviado' },
  aceito:   { nome: 'Aceito', cls: 'pos' },
  recusado: { nome: 'Recusado', cls: 'neg' },
};
const statusDe = o => orcAceito(o) ? 'aceito' : orcRecusado(o) ? 'recusado' : (o.status === 'enviado' ? 'enviado' : 'pendente');
const aberto = o => { const s = statusDe(o); return (s === 'pendente' || s === 'enviado') && !o.arquivado; };
// Em aberto e já passou da validade (sem validade: mais de 7 dias)
// Veio do sistema de comissão e ainda não foi pro app do cliente
export const daComissaoSemApp = o => aberto(o) && !!(o.origemComissaoId || o.origemComissao) && !o.appAtendimentoId;
export const vencido = o => aberto(o) && ((o.validade && o.validade < hojeISO()) || (!o.validade && diasDesde(o.criadoEm || o.data) > 7));

let filtro = 'abertos';
let termo = '';
let atual = null;     // orçamento em edição (cópia)
let sujo = false;

export function tela(param) {
  if (param === 'novo') { if (!atual || !atual._novo) novo(); return formulario(); }
  if (param === 'da-comissao') { filtro = 'comissao'; atual = null; return lista(); }
  if (param && param !== 'lista') {
    if (!atual || atual.id !== param) { const o = S.orcamentos.find(x => x.id === param); if (o) { atual = prepara(copia(o)); sujo = false; } }
    if (atual) return formulario();
  }
  atual = null;
  return lista();
}

// ── Lista ───────────────────────────────────────────────────────────
function lista() {
  const cont = { abertos: 0, aceitos: 0, receber: 0, recusados: 0, arquivados: 0, todos: S.orcamentos.length, comissao: S.orcamentos.filter(daComissaoSemApp).length };
  S.orcamentos.forEach(o => { const s = statusDe(o); if (o.arquivado) cont.arquivados++; if (aberto(o)) cont.abertos++; if (s === 'aceito') cont.aceitos++; if (s === 'aceito' && !o.pago) cont.receber++; if (s === 'recusado') cont.recusados++; });
  let itens = S.orcamentos.filter(o => {
    const s = statusDe(o);
    if (filtro === 'abertos') return aberto(o);
    if (filtro === 'comissao') return daComissaoSemApp(o);
    if (filtro === 'arquivados') return !!o.arquivado;
    if (filtro === 'aceitos') return s === 'aceito';
    if (filtro === 'receber') return s === 'aceito' && !o.pago;
    if (filtro === 'recusados') return s === 'recusado';
    return true;
  });
  if (termo) { const q = termo.toLowerCase(); itens = itens.filter(o => [o.cliente, o.veiculo, o.placa, o.telefone].join(' ').toLowerCase().includes(q)); }
  const nVenc = S.orcamentos.filter(vencido).length;
  const soma = itens.reduce((s, o) => s + totalOrcamento(o).total, 0);
  const chip = (k, n) => `<button class="filtro ${filtro === k ? 'ativo' : ''}" data-acao="filtro-orc" data-f="${k}">${n} <span class="mudo">${cont[k]}</span></button>`;

  return `
  <div class="cabecalho">
    <div><h1>Orçamentos</h1><div class="sub">${itens.length} orçamento(s) · ${moeda(soma)}</div></div>
    <div class="acoes"><button class="btn btn-primario" data-acao="novo-orc">${icone('mais')} Novo orçamento</button></div>
  </div>
  <div class="caixa">
    <div class="filtros">
      ${cont.comissao || filtro === 'comissao' ? chip('comissao', 'Falta mandar pro app') : ''}${chip('abertos', 'Em aberto')}${chip('aceitos', 'Aceitos')}${chip('receber', 'A receber')}${chip('recusados', 'Recusados')}${cont.arquivados ? chip('arquivados', 'Arquivados') : ''}${chip('todos', 'Todos')}
      <input type="search" class="busca" placeholder="Cliente, moto ou placa…" value="${esc(termo)}" data-digitar="busca-orc" data-sem-redesenho>
    </div>
    ${filtro === 'abertos' && nVenc ? `<div class="faixa" style="display:flex;align-items:center;gap:10px;margin:0 0 10px"><span style="flex:1"><b>${nVenc}</b> orçamento(s) em aberto já passaram da validade.</span><button class="btn btn-p" data-acao="arquivar-vencidos">Arquivar vencidos</button></div>` : ''}
    <div class="lista">
      ${itens.length ? itens.map(o => {
        const s = statusDe(o), t = totalOrcamento(o).total, pago = num(o.valorPago);
        const dias = diasDesde(o.criadoEm || o.data);
        return `<div class="linha clicavel" data-acao="ir" data-tela="orcamentos" data-p="${esc(o.id)}">
          <div class="principal">
            <div class="titulo">${esc(o.cliente || 'Sem cliente')}</div>
            <div class="meta">${esc([o.veiculo, o.placa].filter(Boolean).join(' · ') || '—')} · ${dataBR(o.data || o.criadoEm)}${aberto(o) && dias >= 3 ? ` · há ${dias} dias` : ''}</div>
          </div>
          ${s === 'aceito' ? `<span class="etiqueta ${o.pago ? 'pos' : 'forte'}">${o.pago ? 'Pago' : pago > 0 ? 'Pago ' + moeda(pago) : 'A receber'}</span>` : ''}
          ${daComissaoSemApp(o) ? '<span class="etiqueta forte">Falta mandar pro app</span>' : ''}
          ${o.arquivado ? '<span class="etiqueta">Arquivado</span>' : `<span class="etiqueta ${STATUS[s].cls || ''}">${STATUS[s].nome}</span>`}
          <div class="valor">${moeda(t)}</div>
        </div>`;
      }).join('') : '<div class="vazio">Nenhum orçamento aqui.</div>'}
    </div>
  </div>`;
}

// ── Formulário ──────────────────────────────────────────────────────
function prepara(o) {
  o.itens = (Array.isArray(o.itens) ? o.itens : []).map(it => {
    if (!it || 'peca' in it || 'mao' in it) return it || { desc: '', peca: '', mao: '' };
    const v = valoresItem(it), q = num(it.qtd);
    const desc = (q > 1 ? String(it.qtd).replace('.', ',') + 'x ' : '') + (it.desc || '');
    return { desc, peca: v.peca ? String(v.peca) : '', mao: v.mao ? String(v.mao) : '' };
  });
  o.descTipo = o.descTipo === 'percentual' ? 'percentual' : 'valor';
  if (o.descValor === undefined) o.descValor = '';
  return o;
}
function novo(cli) {
  atual = prepara({
    id: gerarId('orc'), cliente: cli?.nome || '', telefone: cli?.tel || '', veiculo: cli?.veic || '', placa: cli?.placa || '', clienteId: cli?.id || '',
    km: '', data: hojeISO(), validade: somaDias(7), itens: [{ desc: '', peca: '', mao: '' }], obs: '', status: 'pendente', autorizaRodagem: false, _novo: true,
  });
  sujo = false;
}

function formulario() {
  const o = atual, t = totalOrcamento(o), s = statusDe(o);
  return `
  <div class="cabecalho">
    <div class="acoes">
      <button class="btn btn-icone" data-acao="voltar-orc" title="Voltar">${icone('voltar')}</button>
      <div><h1>${o._novo ? 'Novo orçamento' : esc(o.cliente || 'Orçamento')}</h1><div class="sub">${o._novo ? 'Preencha e salve' : 'Criado em ' + dataBR(o.criadoEm || o.data)}</div></div>
    </div>
    <div class="acoes">
      ${!o._novo ? `<button class="btn" data-acao="pdf-orc">${icone('pdf')} PDF</button>
      <button class="btn" data-acao="whats-orc">${icone('whats')} WhatsApp</button>
      ${botaoApp(o)}` : ''}
      <button class="btn btn-primario" data-acao="salvar-orc">Salvar</button>
    </div>
  </div>

  <div class="caixa">
    <div class="caixa-titulo"><h2>Cliente e moto</h2></div>
    <div class="grade g3">
      <label class="campo span2 relativo"><span>Cliente</span>
        <input type="text" value="${esc(o.cliente)}" data-digitar="orc-cliente" data-campo="cliente" autocomplete="off" placeholder="Nome do cliente">
        <div class="sugestoes" id="sug-cliente" hidden></div></label>
      <label class="campo"><span>Telefone</span><input type="text" value="${esc(o.telefone)}" data-digitar="orc-campo" data-campo="telefone"></label>
      <label class="campo"><span>Moto</span><input type="text" value="${esc(o.veiculo)}" data-digitar="orc-campo" data-campo="veiculo" placeholder="Ex: CG 160 Fan"></label>
      <label class="campo"><span>Placa</span><input type="text" value="${esc(o.placa)}" data-digitar="orc-campo" data-campo="placa"></label>
      <label class="campo"><span>KM</span><input type="text" value="${esc(o.km || '')}" data-digitar="orc-campo" data-campo="km"></label>
      <label class="campo"><span>Data</span><input type="date" value="${esc(o.data || '')}" data-digitar="orc-campo" data-campo="data"></label>
      <label class="campo"><span>Validade</span><input type="date" value="${esc(o.validade || '')}" data-digitar="orc-campo" data-campo="validade"></label>
      <label class="campo"><span>Situação</span><select data-mudar="orc-status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${s === k ? 'selected' : ''}>${v.nome}</option>`).join('')}</select></label>
    </div>
  </div>

  <div class="caixa">
    <div class="caixa-titulo"><h2>Itens</h2>
      <div class="acoes"><button class="btn btn-p" data-acao="item-add">${icone('mais')} Item</button></div></div>
    <p class="mudo" style="margin:-6px 0 10px;font-size:.8rem">Digite o valor normal (à vista) da peça e da mão de obra. A taxa da maquininha é somada sozinha.</p>
    <div style="overflow-x:auto"><table class="tabela" id="tabela-itens">
      <thead><tr><th>Item</th><th style="width:120px" class="num">Peça</th><th style="width:120px" class="num">Mão de obra</th><th style="width:110px" class="num">No cartão</th><th style="width:40px"></th></tr></thead>
      <tbody>${o.itens.map((it, i) => `<tr>
        <td><input type="text" value="${esc(it.desc)}" data-digitar="item" data-i="${i}" data-campo="desc" placeholder="Ex: Seta dianteira"></td>
        <td><input type="number" class="num" min="0" step="0.01" value="${esc(it.peca)}" data-digitar="item" data-i="${i}" data-campo="peca" placeholder="0,00"></td>
        <td><input type="number" class="num" min="0" step="0.01" value="${esc(it.mao)}" data-digitar="item" data-i="${i}" data-campo="mao" placeholder="0,00"></td>
        <td class="num mono" id="cart-${i}">${moeda(cartaoItem(it, t.total))}</td>
        <td><button class="btn btn-fantasma btn-p btn-icone" data-acao="item-del" data-i="${i}" title="Remover">${icone('lixo')}</button></td></tr>`).join('')}</tbody>
    </table></div>
    <div class="grade g3" style="margin-top:14px">
      <label class="campo"><span>Desconto</span><input type="number" min="0" step="0.01" value="${esc(o.descValor)}" data-digitar="orc-campo" data-campo="descValor"></label>
      <label class="campo"><span>Tipo de desconto</span><select data-mudar="orc-desc-tipo"><option value="valor" ${o.descTipo === 'valor' ? 'selected' : ''}>Em reais (R$)</option><option value="percentual" ${o.descTipo === 'percentual' ? 'selected' : ''}>Em porcentagem (%)</option></select></label>
      <div class="totais" id="totais">${totaisHTML(t)}</div>
    </div>
  </div>

  <div class="caixa">
    <div class="caixa-titulo"><h2>Observações</h2></div>
    <textarea data-digitar="orc-campo" data-campo="obs" placeholder="Observações para o cliente…">${esc(o.obs || '')}</textarea>
    <label class="check" style="margin-top:10px"><input type="checkbox" data-mudar="orc-rodagem" ${o.autorizaRodagem ? 'checked' : ''}> Cliente autorizou teste de rodagem</label>
  </div>

  ${!o._novo ? caixaApp(o) : ''}

  ${!o._novo && s === 'aceito' ? `<div class="caixa">
    <div class="caixa-titulo"><h2>Pagamento</h2><span class="etiqueta ${o.pago ? 'pos' : 'forte'}">${o.pago ? 'Pago' : 'A receber'}</span></div>
    <div class="acoes"><span class="mudo">Recebido: <b class="mono">${moeda(o.valorPago || (o.pago ? t.total : 0))}</b> de <b class="mono">${moeda(t.total)}</b></span>
      ${!o.pago ? `<button class="btn" data-acao="pagar-orc" style="margin-left:auto">Registrar pagamento</button>` : `<button class="btn btn-fantasma" data-acao="despagar-orc" style="margin-left:auto">Desfazer pagamento</button>`}</div>
  </div>` : ''}

  ${caixaNotaHTML(o)}

  ${!o._novo ? `<div class="acoes" style="margin-top:16px">
    <button class="btn btn-fantasma" data-acao="duplicar-orc">${icone('copiar')} Duplicar</button>
    ${o.arquivado || s === 'pendente' || s === 'enviado' ? `<button class="btn btn-fantasma" data-acao="arquivar-orc">${o.arquivado ? 'Desarquivar' : 'Arquivar'}</button>` : ''}
    <button class="btn btn-perigo" data-acao="excluir-orc" style="margin-left:auto">${icone('lixo')} Excluir orçamento</button>
  </div>` : ''}`;
}
// Mesmo resumo do PDF do sistema de comissão: Peças, Mão de obra, total no cartão e o Pix embaixo
const cartaoItem = (it, base) => { const v = valoresItem(it); return Math.round((noCartao(v.peca, base) + noCartao(v.mao, base)) * 100) / 100; };
const totaisHTML = (t, o) => {
  const r = resumoOrc(o || atual || {}, t);
  const l = (n, v) => `<div class="lin"><span>${n}</span><b class="mono">${v}</b></div>`;
  return `<div class="resumo-orc">
    ${l('Peças', moeda(r.pecas))}${l('Mão de obra', moeda(r.mao))}
    ${r.desconto > 0 ? l('Desconto', '− ' + moeda(r.desconto)) : ''}
    <div class="tot-cartao">${esc(linhaCartao(r.vista, r.c))}</div>
    <div class="parc">${esc(linhaPix(r.vista, r.c))}</div>
    ${r.vista > 0 ? `<div class="parc mudo">Taxa da maquininha embutida: ${r.n}x · ${pctBR(r.pct)} = ${moeda(r.taxa)}</div>` : ''}
  </div>`;
};

function atualizarTotais() {
  const el = document.getElementById('totais'); if (el) el.innerHTML = totaisHTML(totalOrcamento(atual));
  const tt = totalOrcamento(atual).total;
  atual.itens.forEach((it, i) => { const c = document.getElementById('cart-' + i); if (c) c.textContent = moeda(cartaoItem(it, tt)); });
}

async function salvar(msg = 'Orçamento salvo') {
  const o = atual;
  if (!String(o.cliente || '').trim()) { erro('Informe o nome do cliente.'); return false; }
  o.itens = (o.itens || []).filter(itemValido);
  const eraNovo = o._novo; delete o._novo;
  // cadastra o cliente automaticamente se ainda não existir
  if (!o.clienteId && !S.clientes.some(c => (c.nome || '').trim().toLowerCase() === o.cliente.trim().toLowerCase())) {
    const c = await salvarCliente({ nome: o.cliente.trim(), tel: o.telefone || '', veic: o.veiculo || '', placa: o.placa || '' });
    o.clienteId = c.id;
  }
  await salvarOrcamento(o);
  if (eraNovo) registrarLog('ORCAMENTO_CRIADO', { id: o.id, cliente: o.cliente, total: o.calc.total });
  sujo = false;
  aviso(msg);
  window.zlIr('orcamentos', o.id);
  return true;
}

function textoWhats(o) {
  const t = totalOrcamento(o), emp = S.empresa.nomeFantasia || 'ZL Motos';
  let s = `*${emp} — Orçamento*\n\nCliente: ${o.cliente}\n`;
  if (o.veiculo || o.placa) s += `Moto: ${[o.veiculo, o.placa].filter(Boolean).join(' · ')}\n`;
  s += `Data: ${dataBR(o.data)}${o.validade ? ` · Válido até ${dataBR(o.validade)}` : ''}\n\n`;
  const r = resumoOrc(o, t);
  r.linhas.forEach(l => {
    const partes = [l.peca > 0 ? `peça ${moeda(l.peca)}` : '', l.mao > 0 ? `mão de obra ${moeda(l.mao)}` : ''].filter(Boolean);
    s += `• ${l.desc || 'Item'} — ${partes.length > 1 ? partes.join(' + ') + ' = ' : ''}${moeda(l.total)}\n`;
  });
  s += `\nPeças: ${moeda(r.pecas)}\nMão de obra: ${moeda(r.mao)}\n`;
  if (r.desconto > 0) s += `Desconto: − ${moeda(r.desconto)}\n`;
  s += `\n*${linhaCartao(r.vista, r.c)}*\n${linhaPix(r.vista, r.c)}`;
  if (o.obs) s += `\n\nObs: ${o.obs}`;
  return s;
}


// ── App do cliente ──────────────────────────────────────────────────
const NOMES_APP = { recebida: 'Recebida', diagnostico: 'Em diagnóstico', aguardando: 'Aguardando aprovação', execucao: 'Em execução', pronta: 'Pronta pra retirar', entregue: 'Entregue' };
const normPlaca = p => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Cliente cadastrado com a mesma placa (pra puxar celular e nome)
export function clientePelaPlaca(placa) {
  const p = normPlaca(placa); if (!p) return null;
  return S.clientes.find(c => normPlaca(c.placa) === p) || null;
}
// "Impressão digital" dos itens: muda se alguém mexer no orçamento depois de mandar pro app
const assinatura = o => JSON.stringify((o.itens || []).map(it => { const v = valoresItem(it); return [String(it.desc || '').trim(), v.peca, v.mao]; }).filter(x => x[0] || x[1] || x[2]));
function botaoApp(o) {
  const a = atendimentoDo(o.id);
  if (!appOk()) return '';
  return `<button class="btn" data-acao="app-orc">${a ? 'Reenviar pro app' : 'Mandar pro app do cliente'}</button>`;
}
function caixaApp(o) {
  const a = atendimentoDo(o.id);
  if (!appOk()) {
    return o.appAtendimentoId ? `<div class="caixa"><div class="caixa-titulo"><h2>App do cliente</h2></div><p class="mudo" style="margin:0">Enviado pro app. Entre no app do cliente em Ajustes pra ver a resposta do cliente aqui.</p></div>` : '';
  }
  const semCel = !String(o.telefone || '').trim();
  const cad = semCel ? clientePelaPlaca(o.placa) : null;
  const faixaCel = semCel ? `<div class="faixa ${cad && cad.tel ? '' : 'neg'}" style="margin:0 0 14px">${cad && cad.tel ? `Sem celular aqui. No cadastro da placa ${esc(o.placa)} tem <b>${esc(cad.tel)}</b> (${esc(cad.nome || '')}): ele é usado ao mandar pro app.` : 'Sem celular do cliente: coloque o celular com DDD antes de mandar pro app.'}</div>` : '';
  if (!a) return faixaCel;
  let resp = '<span class="mudo">O cliente ainda não respondeu.</span>';
  const mudou = !a.aprovacao && o.appAssinatura && assinatura(o) !== o.appAssinatura;
  if (a.aprovacao) {
    const d = ac().decisaoDoCliente(a);
    resp = d.aprovados.length
      ? `<span class="pos"><b>Cliente aprovou pelo app</b>${d.recusados.length ? ' · recusou: ' + esc(d.recusados.map(x => x.nome).join(', ')) : ' tudo'}</span>`
      : '<span class="neg"><b>Cliente recusou o orçamento no app</b></span>';
  }
  return faixaCel + `<div class="caixa"><div class="caixa-titulo"><h2>App do cliente</h2><span class="etiqueta forte">${esc(a.aprovacao && a.status === 'aguardando' ? 'Cliente respondeu' : (NOMES_APP[a.status] || a.status || ''))}</span></div>
    ${mudou ? '<div class="faixa neg" style="margin:0 0 10px">Você mudou o orçamento depois de mandar pro app. Toque em <b>Reenviar pro app</b> pro cliente ver a versão nova.</div>' : ''}
    ${a.status === 'entregue' ? '<div class="mudo" style="margin:0 0 10px;font-size:.85rem">Entregue no app, com garantia de 90 dias.</div>' : ''}
    <div class="acoes">${resp}<a class="btn btn-p" style="margin-left:auto" target="_blank" rel="noopener" href="${linkWhats(o.telefone, 'Olá, ' + (o.cliente || '') + '! Acompanhe sua moto e o orçamento pelo app da ZL Motos, tocando neste link (é só seu, não compartilhe): ' + ac().linkAcesso(a.codigoAcesso))}">${icone('whats')} Mandar link de novo</a></div></div>`;
}
async function mandarApp() {
  const o = atual;
  if (!String(o.telefone || '').trim()) {
    const cad = clientePelaPlaca(o.placa);
    if (!cad || !cad.tel) return erro('Coloque o celular do cliente (com DDD) antes de mandar pro app.');
    o.telefone = cad.tel; if (!String(o.cliente || '').trim()) o.cliente = cad.nome || ''; if (!o.clienteId && cad.id) o.clienteId = cad.id;
    sujo = true; aviso('Celular puxado do cadastro pela placa');
  }
  if (!String(o.cliente || '').trim()) return erro('Coloque o nome do cliente antes de mandar pro app.');
  if (sujo && !(await salvar('Orçamento salvo'))) return;
  const linhas = (o.itens || []).map((it, i) => ({ i, desc: it.desc, ...valoresItem(it) }));
  if (!appOk()) return erro('Entre no app do cliente em Ajustes primeiro.');
  const itens = ac().itensParaApp(linhas);
  if (!itens.length) return erro('Coloque valor de peça ou mão de obra em pelo menos um item.');
  const jaTinha = !!atendimentoDo(o.id);
  if (jaTinha && !(await confirmar('Reenviar este orçamento pro app? O cliente vai precisar aprovar de novo.', { botao: 'Reenviar' }))) return;
  // Abre a aba do WhatsApp já no clique (o navegador só deixa abrir janela assim)
  let aba = null;
  try { aba = window.open('', 'zl-whatsapp'); if (aba) aba.document.write('<p style="font-family:sans-serif;padding:24px">Mandando pro app e preparando a mensagem do WhatsApp…</p>'); } catch (e) {}
  try {
    const r = await ac().mandarParaApp({ orcId: o.id, cliente: o.cliente, telefone: o.telefone, veiculo: o.veiculo, placa: o.placa, km: o.km, itens });
    o.appAtendimentoId = r.id; o.appEnviadoEm = new Date().toISOString(); o.appAssinatura = assinatura(o); delete o.appAprovadoEm;
    if (statusDe(o) === 'pendente') o.status = 'enviado';
    await salvarOrcamento(o);
    registrarLog('ORCAMENTO_ENVIADO_APP', { id: o.id, cliente: o.cliente });
    const texto = 'Olá, ' + (o.cliente || '') + '! O orçamento da sua ' + (o.veiculo || 'moto') + ' está no app da ZL Motos. Veja os itens, as fotos e aprove por lá, tocando neste link (é só seu, não compartilhe): ' + ac().linkAcesso(r.codigo);
    if (aba && !aba.closed) aba.location.href = linkWhats(o.telefone, texto);
    aviso(jaTinha ? 'Orçamento reenviado pro app' : 'Orçamento mandado pro app do cliente');
    window.zlDesenhar();
  } catch (e) {
    if (aba && !aba.closed) aba.close();
    erro(e.message || 'Não deu pra mandar pro app.');
  }
}
// Cliente respondeu no app → atualiza o orçamento daqui (uma vez por resposta)
export async function aplicarAprovacaoDoApp(a) {
  const o = S.orcamentos.find(x => x.id === a.origemOrcamentoId);
  if (!o) return;
  const chave = a.aprovacao && a.aprovacao.em && a.aprovacao.em.toMillis ? a.aprovacao.em.toMillis() : 0;
  if (!chave || o.appAprovadoEm === chave) return;
  const n = copia(o), d = ac().decisaoDoCliente(a);
  n.appAprovadoEm = chave;
  n.appAtendimentoId = n.appAtendimentoId || a.id;
  if (!d.aprovados.length) {
    n.status = 'recusado';
  } else {
    // tira do orçamento o que o cliente recusou (peça e/ou mão de obra de cada item)
    d.recusados.forEach(r => {
      const it = n.itens && n.itens[r.ref]; if (!it) return;
      if (r.tipo === 'Peça') it.peca = ''; else it.mao = '';
    });
    n.itens = (n.itens || []).filter(it => valoresItem(it).peca || valoresItem(it).mao);
    if (d.recusados.length) n.obs = ((n.obs ? n.obs + '\n' : '') + 'Recusado pelo cliente no app: ' + d.recusados.map(x => x.nome).join(', ')).trim();
    n.status = 'aceito';
  }
  n.appAssinatura = assinatura(n);
  await salvarOrcamento(n);
  registrarLog('ORCAMENTO_RESPOSTA_APP', { id: n.id, status: n.status });
  if (atual && atual.id === n.id && !sujo) atual = prepara(copia(n));
  aviso(n.status === 'aceito' ? 'Cliente aprovou pelo app: ' + (n.cliente || '') : 'Cliente recusou pelo app: ' + (n.cliente || ''), n.status === 'aceito' ? 'ok' : 'erro', 6000);
}

// ── Ações ───────────────────────────────────────────────────────────
export const acoes = {
  ...acoesNota({ atual: () => atual, salvar: msg => salvar(msg), sujo: () => sujo }),
  'novo-orc': () => { novo(); window.zlIr('orcamentos', 'novo'); },
  'filtro-orc': el => { filtro = el.dataset.f; window.zlDesenhar(); },
  'voltar-orc': async () => {
    if (sujo && !(await confirmar('Sair sem salvar as alterações deste orçamento?', { botao: 'Sair sem salvar', perigo: true }))) return;
    atual = null; sujo = false; window.zlIr('orcamentos');
  },
  'salvar-orc': () => salvar(),
  'app-orc': () => mandarApp(),
  'item-add': () => { atual.itens.push({ desc: '', peca: '', mao: '' }); sujo = true; window.zlDesenhar(); const ins = document.querySelectorAll('#tabela-itens tbody tr:last-child input'); ins[0] && ins[0].focus(); },
  'item-del': el => { atual.itens.splice(+el.dataset.i, 1); sujo = true; window.zlDesenhar(); },
  'escolher-cliente': el => {
    const c = S.clientes.find(x => x.id === el.dataset.id); if (!c) return;
    Object.assign(atual, { cliente: c.nome, telefone: c.tel || c.telefone || atual.telefone, veiculo: c.veic || atual.veiculo, placa: c.placa || atual.placa, clienteId: c.id });
    sujo = true; window.zlDesenhar();
  },
  'pdf-orc': () => orcamentoPDF(atual),
  'arquivar-orc': async () => { atual.arquivado = !atual.arquivado; await salvar(atual.arquivado ? 'Orçamento arquivado' : 'Orçamento voltou para a lista'); },
  'arquivar-vencidos': async () => {
    const vs = S.orcamentos.filter(vencido);
    if (!vs.length) return;
    if (!(await confirmar(`Arquivar ${vs.length} orçamento(s) em aberto que já passaram da validade? Eles saem da lista "Em aberto" e dos avisos, mas continuam guardados em "Arquivados".`, { botao: 'Arquivar' }))) return;
    for (const o of vs) await salvarOrcamento({ ...copia(o), arquivado: true });
    aviso(vs.length + ' orçamento(s) arquivado(s)'); window.zlDesenhar();
  },
  'whats-orc': () => {
    // Celular: manda o PDF anexado pelo menu de compartilhar. Computador: abre o WhatsApp com o texto.
    if (podeCompartilharArquivo()) orcamentoPDF(atual, { compartilhar: true, texto: `Olá! Segue o orçamento da ${S.empresa.nomeFantasia || 'ZL Motos'}.` });
    else window.open(linkWhats(atual.telefone, textoWhats(atual)), '_blank');
    if (statusDe(atual) === 'pendente') { atual.status = 'enviado'; salvar('Marcado como enviado'); }
  },
  'pagar-orc': () => {
    const t = totalOrcamento(atual).total, ja = num(atual.valorPago);
    abrirModal({
      titulo: 'Registrar pagamento',
      corpo: `<p class="mudo" style="margin:0">Total ${moeda(t)} · já recebido ${moeda(ja)}</p>
        <label class="campo"><span>Forma de pagamento</span><select name="forma" data-mudar="pag-forma"><option value="">—</option>${FORMAS.map(f => `<option>${f}</option>`).join('')}</select></label>
        <label class="campo"><span>Valor recebido agora (R$)</span><input type="number" step="0.01" min="0" name="valor" id="pag-valor" value="${(t - ja).toFixed(2)}"></label>
        <p class="mudo" style="margin:0;font-size:.8rem">No cartão o valor já vem com a taxa embutida: ${esc(linhaCartao(t, cartaoOrc(atual, totalOrcamento(atual))))}.</p>
        <p class="mudo" style="margin:0;font-size:.8rem">Isto só marca o orçamento como pago. A entrada no Caixa você lança à mão.</p>`,
      rodape: `<div class="direita"><button class="btn" data-acao="fechar-modal">Cancelar</button><button class="btn btn-primario" data-acao="confirmar-pagamento">Confirmar</button></div>`
    });
  },
  'confirmar-pagamento': async () => {
    const f = lerForm(document.querySelector('.modal'));
    const v = num(f.valor); if (!(v > 0)) return erro('Informe o valor recebido.');
    const t = totalOrcamento(atual).total;
    atual.valorPago = Math.round((num(atual.valorPago) + v) * 100) / 100;
    atual.pago = atual.valorPago >= t - 0.009;
    if (f.forma) atual.formaPgto = f.forma;
    // Não lança nada no Caixa: as entradas são lançadas à mão.
    fecharModal();
    const quitou = atual.pago, valorFinal = atual.valorPago, idOrc = atual.id;
    if (!(await salvar(quitou ? 'Orçamento quitado' : 'Pagamento parcial registrado'))) return;
    // Quitou → moto entregue no app do cliente, com garantia de 90 dias
    const a = quitou && appOk() ? atendimentoDo(idOrc) : null;
    if (a && a.status !== 'entregue') {
      try { await ac().marcarEntregue(a.id, valorFinal); aviso('App do cliente: moto marcada como entregue (garantia de 90 dias)'); }
      catch (e) { erro('Pago aqui, mas não consegui marcar como entregue no app: ' + (e.message || e)); }
    }
  },
  'despagar-orc': async () => { if (!(await confirmar('Marcar este orçamento como não pago?'))) return; atual.pago = false; atual.valorPago = 0; await salvar('Pagamento desfeito'); },
  'duplicar-orc': () => { const c = copia(atual); Object.assign(c, { id: gerarId('orc'), data: hojeISO(), validade: somaDias(7), status: 'pendente', pago: false, valorPago: 0, criadoEm: '', _novo: true }); delete c.nfse; delete c.entradaComissao; atual = prepara(c); sujo = true; window.zlIr('orcamentos', atual.id); aviso('Cópia criada — confira e salve'); },
  'excluir-orc': async () => {
    if (!(await confirmar(`Excluir o orçamento de ${esc(atual.cliente)} (${moeda(totalOrcamento(atual).total)})? Isso não pode ser desfeito.`, { botao: 'Excluir', perigo: true }))) return;
    await excluirOrcamento(atual.id); atual = null; aviso('Orçamento excluído'); window.zlIr('orcamentos');
  },
};
export const mudancas = {
  'orc-status': el => { atual.status = el.value; sujo = true; window.zlDesenhar(); },
  'orc-desc-tipo': el => { atual.descTipo = el.value; sujo = true; atualizarTotais(); },
  'orc-rodagem': el => { atual.autorizaRodagem = el.checked; sujo = true; },
  'item-cat': el => { atual.itens[+el.dataset.i].cat = el.value; sujo = true; atualizarTotais(); },
  // Cartão: sugere o valor com a taxa embutida; Pix/dinheiro: o valor à vista
  'pag-forma': el => {
    const t = totalOrcamento(atual).total, ja = num(atual.valorPago), inp = document.getElementById('pag-valor');
    if (!inp) return;
    const cheio = /cr[eé]dito|d[eé]bito/i.test(el.value) ? cartaoOrc(atual, totalOrcamento(atual)).total : t;
    inp.value = Math.max(0, cheio - ja).toFixed(2);
  },
};
export const digitacao = {
  'orc-campo': el => { atual[el.dataset.campo] = el.value; sujo = true; if (el.dataset.campo === 'descValor') atualizarTotais(); },
  'item': el => { atual.itens[+el.dataset.i][el.dataset.campo] = el.value; sujo = true; atualizarTotais(); },
  'orc-cliente': el => {
    atual.cliente = el.value; atual.clienteId = ''; sujo = true;
    const q = el.value.trim().toLowerCase(), box = document.getElementById('sug-cliente');
    const sug = q.length < 2 ? [] : S.clientes.filter(c => (c.nome || '').toLowerCase().includes(q) || soNumeros(c.tel).includes(soNumeros(q) || '#')).slice(0, 8);
    box.hidden = !sug.length;
    box.innerHTML = sug.map(c => `<button type="button" data-acao="escolher-cliente" data-id="${esc(c.id)}"><b>${esc(c.nome)}</b> <span class="mudo">${esc([c.tel, c.veic, c.placa].filter(Boolean).join(' · '))}</span></button>`).join('');
  },
  'busca-orc': el => {
    termo = el.value; clearTimeout(el._t);
    el._t = setTimeout(() => { const pos = el.selectionStart; delete el.dataset.semRedesenho; window.zlDesenhar(); const n = document.querySelector('[data-digitar="busca-orc"]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250);
  },
};
export const novoParaCliente = cli => { novo(cli); window.zlIr('orcamentos', atual.id); };
