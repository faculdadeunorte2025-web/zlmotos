// Caixa: lançamentos do mês (entradas, saídas e contas fixas).
import { S, calcMes, salvarLancamentos, trocarAno, garantirMeses, copiarFixas } from '../dados.js';
import { registrarLog } from '../firebase.js';
import { MESES, FORMAS, moeda, num, esc, hojeISO, horaAgora, diaSemana, dataBR, gerarId, abrirModal, fecharModal, confirmar, aviso, erro, icone, lerForm } from '../util.js';
import { relatorioMensalPDF } from '../pdf.js';

let filtro = 'todos';
let termo = '';
let cat = '';   // categoria escolhida (só vale para saídas/fixas)
let conferir = false; // quadro "Conferir com o banco" aberto

const catDe = t => t.lista === 'fixos' ? 'Fixo' : (t.x.cat || 'Outros');

// Junta as 3 listas do mês numa só, com referência para editar
function itensDoMes(m) {
  const d = S.dados[m] || { entradas: [], variaveis: [], fixos: [] };
  const out = [];
  d.entradas.forEach((x, i) => out.push({ tipo: 'entrada', lista: 'entradas', i, x, desc: x.desc, valor: num(x.valor) + num(x.valor2), info: [x.formaPgto, x.formaPgto2].filter(Boolean).join(' + ') }));
  d.variaveis.forEach((x, i) => out.push({ tipo: x.cat === 'Fixo' ? 'fixa' : 'saida', lista: 'variaveis', i, x, desc: x.desc, valor: num(x.valor) + num(x.valor2), info: [x.cat, x.formaPgto].filter(Boolean).join(' · ') }));
  d.fixos.forEach((x, i) => out.push({ tipo: 'fixa', lista: 'fixos', i, x, desc: x.nome, valor: num(x.valor), info: 'Conta fixa' }));
  return out;
}

export function tela() {
  garantirMeses();
  const m = S.mes, c = calcMes(m);
  const anoHoje = new Date().getFullYear();
  const anos = []; for (let a = anoHoje - 4; a <= anoHoje + 1; a++) anos.push(a);
  if (!anos.includes(S.ano)) anos.push(S.ano);

  const todosDoMes = itensDoMes(m).filter(t => !(t.lista === 'fixos' && !num(t.x.valor) && !t.x.data));
  // categorias usadas no mês, com o total de cada uma (maior primeiro)
  const totCat = {};
  todosDoMes.forEach(t => { if (t.tipo !== 'entrada') totCat[catDe(t)] = (totCat[catDe(t)] || 0) + t.valor; });
  if (cat && !(cat in totCat)) totCat[cat] = 0;
  const catsMes = Object.keys(totCat).sort((a, b) => totCat[b] - totCat[a] || a.localeCompare(b));

  let itens = itensDoMes(m);
  if (cat) itens = itens.filter(t => t.tipo !== 'entrada' && catDe(t) === cat);
  if (filtro === 'entradas') itens = itens.filter(t => t.tipo === 'entrada');
  if (filtro === 'saidas') itens = itens.filter(t => t.tipo === 'saida');
  if (filtro === 'fixas') itens = itens.filter(t => t.tipo === 'fixa');
  if (termo) { const q = termo.toLowerCase(); itens = itens.filter(t => (t.desc + ' ' + t.info).toLowerCase().includes(q)); }
  // fixas sem valor nem data (modelo) só aparecem no filtro "Fixas"
  if (filtro !== 'fixas') itens = itens.filter(t => !(t.lista === 'fixos' && !num(t.x.valor) && !t.x.data));

  const filtrando = !!(cat || termo || filtro !== 'todos');
  const fEnt = itens.filter(t => t.tipo === 'entrada').reduce((s, t) => s + t.valor, 0);
  const fSai = itens.filter(t => t.tipo !== 'entrada').reduce((s, t) => s + t.valor, 0);
  const resumoFiltro = filtrando && itens.length ? `<div class="resumo-filtro">
      <span>${itens.length} lançamento${itens.length > 1 ? 's' : ''}${cat ? ' em <b>' + esc(cat) + '</b>' : ''}</span>
      ${fEnt ? `<span>Entradas <b class="pos mono">${moeda(fEnt)}</b></span>` : ''}
      ${fSai ? `<span>Saídas <b class="neg mono">${moeda(fSai)}</b></span>` : ''}
      ${fEnt && fSai ? `<span>Saldo <b class="mono ${fEnt - fSai >= 0 ? 'pos' : 'neg'}">${moeda(fEnt - fSai)}</b></span>` : ''}
      <button class="btn btn-p btn-fantasma" data-acao="limpar-filtro-caixa">Limpar filtro</button>
    </div>` : '';

  const porDia = {};
  itens.forEach(t => { const k = t.x.data || ''; (porDia[k] = porDia[k] || []).push(t); });
  const dias = Object.keys(porDia).sort().reverse();

  const lista = dias.length ? dias.map(dia => {
    const doDia = porDia[dia].sort((a, b) => String(b.x.hora || '').localeCompare(String(a.x.hora || '')));
    const saldo = doDia.reduce((s, t) => s + (t.tipo === 'entrada' ? t.valor : -t.valor), 0);
    return `<div class="dia"><span>${dia ? diaSemana(dia) : 'Sem data'}</span><span class="mono ${saldo >= 0 ? 'pos' : 'neg'}">${saldo >= 0 ? '+' : '−'} ${moeda(Math.abs(saldo))}</span></div>`
      + doDia.map(t => `
      <div class="linha clicavel lanc ${t.tipo === 'entrada' ? 'lanc-ent' : 'lanc-sai'}" data-acao="editar-lanc" data-ref="${refDe(m, t)}">
        <div class="principal">
          <div class="titulo">${esc(t.desc || 'Sem descrição')}</div>
          <div class="meta"><span class="lanc-tipo">${t.tipo === 'entrada' ? 'Entrada' : t.tipo === 'fixa' ? 'Fixa' : 'Saída'}</span>${t.info ? ' · ' + esc(t.info) : ''}${t.x.hora ? ' · ' + esc(t.x.hora) : ''}</div>
        </div>
        ${t.tipo !== 'entrada' ? `<span class="etiqueta ${t.x.pago ? '' : 'forte'}">${t.x.pago ? 'Pago' : 'A pagar'}</span>` : ''}
        <div class="valor ${t.tipo === 'entrada' ? 'pos' : 'neg'}">${t.tipo === 'entrada' ? '+' : '−'} ${moeda(t.valor)}</div>
      </div>`).join('');
  }).join('') : `<div class="vazio">Nenhum lançamento ${filtrando ? 'com esse filtro' : 'neste mês'}.</div>`;

  const chip = (k, n) => `<button class="filtro filtro-${k} ${filtro === k ? 'ativo' : ''}" data-acao="filtro-caixa" data-f="${k}">${n}</button>`;

  return `
  <div class="cabecalho">
    <div class="nav-mes">
      <button class="btn btn-icone" data-acao="mes-ant" title="Mês anterior">${icone('esq')}</button>
      <div class="nome"><h1 style="font-size:1.2rem">${MESES[m]}</h1></div>
      <button class="btn btn-icone" data-acao="mes-prox" title="Próximo mês">${icone('dir')}</button>
      <select data-mudar="ano" style="width:92px;margin-left:6px">${anos.sort().map(a => `<option ${a === S.ano ? 'selected' : ''}>${a}</option>`).join('')}</select>
    </div>
    <div class="acoes">
      <button class="btn" data-acao="novo-lanc" data-tipo="saida">${icone('mais')} Saída</button>
      <button class="btn btn-primario" data-acao="novo-lanc" data-tipo="entrada">${icone('mais')} Entrada</button>
    </div>
  </div>

  <div class="indicadores">
    <div class="indicador"><div class="rotulo">Entradas</div><div class="valor pos">${moeda(c.entradas)}</div></div>
    <div class="indicador"><div class="rotulo">Saídas</div><div class="valor neg">${moeda(c.saidas)}</div><div class="detalhe">Fixas ${moeda(c.fixas)} · Variáveis ${moeda(c.variaveis)}</div></div>
    <div class="indicador"><div class="rotulo">Resultado</div><div class="valor ${c.resultado >= 0 ? 'pos' : 'neg'}">${moeda(c.resultado)}</div></div>
  </div>

  <div class="caixa">
    <div class="filtros">
      ${chip('todos', 'Todos')}${chip('entradas', 'Entradas')}${chip('saidas', 'Saídas')}${chip('fixas', 'Fixas')}
      <select class="filtro-cat ${cat ? 'ativo' : ''}" data-mudar="cat-caixa" title="Filtrar saídas por categoria">
        <option value="">Todas as categorias</option>
        ${catsMes.map(k => `<option value="${esc(k)}" ${k === cat ? 'selected' : ''}>${esc(k)} · ${moeda(totCat[k])}</option>`).join('')}
      </select>
      <input type="search" class="busca" placeholder="Buscar no mês…" value="${esc(termo)}" data-digitar="busca-caixa" data-sem-redesenho>
    </div>
    ${resumoFiltro}
    <div class="lista">${lista}</div>
  </div>

  ${quadroConferencia(m)}

  ${catsMes.length ? `<div class="caixa">
    <div class="caixa-titulo"><h2>Saídas por categoria</h2><span class="mudo" style="font-size:.8rem">toque para filtrar</span></div>
    <div class="cat-barras">${catsMes.filter(k => totCat[k] > 0).map(k => {
      const tot = catsMes.reduce((s, x) => s + totCat[x], 0) || 1, pct = totCat[k] / tot * 100;
      return `<button class="cat-barra ${k === cat ? 'ativo' : ''}" data-acao="cat-caixa" data-cat="${esc(k)}">
        <span class="cat-nome">${esc(k)}</span><span class="cat-trilho"><span style="width:${pct.toFixed(1)}%"></span></span>
        <span class="cat-valor mono">${moeda(totCat[k])}</span><span class="cat-pct mudo">${pct.toFixed(0)}%</span></button>`;
    }).join('')}</div>
  </div>` : ''}

  <div class="caixa">
    <div class="caixa-titulo"><h2>Observações do mês</h2>
      <div class="acoes">
        <button class="btn btn-p" data-acao="copiar-fixas">Copiar fixas do mês anterior</button>
        <button class="btn btn-p" data-acao="csv-mes">Exportar CSV</button>
        <button class="btn btn-p" data-acao="pdf-mes">Relatório PDF</button>
      </div>
    </div>
    <textarea data-mudar="obs" placeholder="Anotações do mês…">${esc(S.dados[m].obs || '')}</textarea>
  </div>`;
}

// ── Conferir com o banco ────────────────────────────────────────────
// Separa o que entrou e saiu por forma de pagamento e aponta lançamentos para conferir.
function quadroConferencia(m) {
  const head = `<div class="caixa-titulo"><h2>Conferir com o banco</h2>
    <button class="btn btn-p" data-acao="conferir-banco">${conferir ? 'Fechar' : 'Abrir conferência'}</button></div>`;
  if (!conferir) return `<div class="caixa">${head}<p class="mudo" style="margin:0;font-size:.84rem">Mostra o que entrou e saiu por forma de pagamento (Dinheiro, PIX, Crédito, Débito) e aponta lançamentos que podem estar errados.</p></div>`;

  const todos = itensDoMes(m).filter(t => !(t.lista === 'fixos' && !num(t.x.valor) && !t.x.data));
  const FS = FORMAS.concat(['Sem forma']);
  const ent = {}, sai = {}; FS.forEach(f => { ent[f] = 0; sai[f] = 0; });
  let aPagar = 0, nAPagar = 0;
  const add = (alvo, forma, v) => { const f = FORMAS.includes(forma) ? forma : 'Sem forma'; alvo[f] += v; };
  todos.forEach(t => {
    const v1 = num(t.x.valor), v2 = num(t.x.valor2);
    if (t.tipo === 'entrada') { add(ent, t.x.formaPgto, v1); if (v2) add(ent, t.x.formaPgto2, v2); return; }
    if (!t.x.pago) { aPagar += t.valor; nAPagar++; return; }
    add(sai, t.x.formaPgto, v1); if (v2) add(sai, t.x.formaPgto2, v2);
  });
  const r2 = v => Math.round(v * 100) / 100;
  const banco = ['PIX', 'Crédito', 'Débito'];
  const bE = r2(banco.reduce((s, f) => s + ent[f], 0)), bS = r2(banco.reduce((s, f) => s + sai[f], 0));
  const linhaF = f => (ent[f] || sai[f]) ? `<tr${f === 'Sem forma' ? ' class="alerta-linha"' : ''}><td>${f}</td><td class="mono pos">${ent[f] ? moeda(ent[f]) : '—'}</td><td class="mono neg">${sai[f] ? moeda(sai[f]) : '—'}</td><td class="mono ${ent[f] - sai[f] >= 0 ? 'pos' : 'neg'}">${moeda(ent[f] - sai[f])}</td></tr>` : '';

  // pontos para conferir
  const avisos = [];
  const ref = t => refDe(m, t);
  const item = (t, txt) => `<button class="conf-item" data-acao="editar-lanc" data-ref="${ref(t)}"><span>${txt}</span><span class="mono ${t.tipo === 'entrada' ? 'pos' : 'neg'}">${moeda(t.valor)}</span></button>`;
  const vistos = {};
  todos.forEach(t => { const k = [t.tipo, (t.desc || '').trim().toLowerCase(), t.valor.toFixed(2), t.x.data].join('|'); (vistos[k] = vistos[k] || []).push(t); });
  const dup = Object.values(vistos).filter(g => g.length > 1);
  if (dup.length) avisos.push(`<div class="conf-grupo"><b>Possíveis lançamentos repetidos</b> <span class="mudo">(mesma descrição, valor e dia)</span>${dup.map(g => g.map(t => item(t, `${dataBR(t.x.data)} · ${esc(t.desc || 'Sem descrição')} <span class="mudo">(${g.length}x)</span>`)).join('')).join('')}</div>`);
  const duas = todos.filter(t => num(t.x.valor2));
  if (duas.length) avisos.push(`<div class="conf-grupo"><b>Pagos em 2 formas</b> <span class="mudo">— confira se o 1º valor é só a parte da 1ª forma, e não o total</span>${duas.map(t => item(t, `${dataBR(t.x.data)} · ${esc(t.desc || '')} <span class="mudo">(${moeda(t.x.valor)} ${esc(t.x.formaPgto || '?')} + ${moeda(t.x.valor2)} ${esc(t.x.formaPgto2 || '?')})</span>`)).join('')}</div>`);
  const semForma = todos.filter(t => t.lista !== 'fixos' && (t.tipo === 'entrada' || t.x.pago) && !FORMAS.includes(t.x.formaPgto));
  if (semForma.length) avisos.push(`<div class="conf-grupo"><b>Sem forma de pagamento</b> <span class="mudo">— não dá pra saber se passou pelo banco</span>${semForma.map(t => item(t, `${dataBR(t.x.data)} · ${esc(t.desc || '')}`)).join('')}</div>`);
  const foraMes = todos.filter(t => t.x.data && +t.x.data.slice(5, 7) - 1 !== m);
  if (foraMes.length) avisos.push(`<div class="conf-grupo"><b>Data de outro mês</b>${foraMes.map(t => item(t, `${dataBR(t.x.data)} · ${esc(t.desc || '')}`)).join('')}</div>`);

  return `<div class="caixa conferencia">${head}
    <table class="tabela-conf"><thead><tr><th>Forma</th><th>Entrou</th><th>Saiu (pago)</th><th>Saldo</th></tr></thead>
      <tbody>${FS.map(linhaF).join('') || '<tr><td colspan="4" class="mudo">Nenhum lançamento neste mês.</td></tr>'}</tbody></table>
    <div class="conf-banco">
      <div><span class="mudo">Pelo banco (PIX + Crédito + Débito)</span><b class="mono ${bE - bS >= 0 ? 'pos' : 'neg'}">${moeda(bE - bS)}</b><span class="mudo">entrou ${moeda(bE)} · saiu ${moeda(bS)}</span></div>
      <div><span class="mudo">Dinheiro em espécie (não passa no banco)</span><b class="mono">${moeda(ent['Dinheiro'] - sai['Dinheiro'])}</b></div>
      ${nAPagar ? `<div><span class="mudo">Saídas ainda "A pagar" (não saíram do banco)</span><b class="mono neg">${moeda(aPagar)}</b><span class="mudo">${nAPagar} lançamento${nAPagar > 1 ? 's' : ''}</span></div>` : ''}
    </div>
    <p class="mudo conf-nota">Crédito e débito caem no banco <b>sem a taxa da maquininha</b> e, no crédito, só depois do prazo da operadora. Por isso o banco mostra menos que o valor lançado aqui.</p>
    ${avisos.length ? `<h3 class="conf-titulo">Para conferir (${avisos.length})</h3>${avisos.join('')}` : '<p class="pos" style="margin:8px 0 0;font-size:.85rem">Nenhum lançamento suspeito neste mês.</p>'}
  </div>`;
}

// ── Modal de lançamento ─────────────────────────────────────────────
function modalLanc({ tipo, ref, x = {} }) {
  const editando = !!ref;
  const ehFixa = tipo === 'fixa', ehEntrada = tipo === 'entrada';
  const cats = ['Fixo'].concat(S.categorias.filter(c => c !== 'Fixo'));
  const forma = (n, v) => `<select name="${n}"><option value="">—</option>${FORMAS.map(f => `<option ${v === f ? 'selected' : ''}>${f}</option>`).join('')}</select>`;
  const dataPadrao = (() => { const h = new Date(); return (h.getFullYear() === S.ano && h.getMonth() === S.mes) ? hojeISO() : `${S.ano}-${String(S.mes + 1).padStart(2, '0')}-01`; })();
  const dividido = x.valor2 !== undefined && x.valor2 !== '';
  const titulo = (editando ? 'Editar ' : 'Nova ') + (ehEntrada ? 'entrada' : ehFixa ? 'conta fixa' : 'saída');

  const corpo = `
    ${!editando ? `<div class="filtros" style="margin:0">
      ${['entrada', 'saida', 'fixa'].map(t => `<button class="filtro ${t === tipo ? 'ativo' : ''}" data-acao="tipo-lanc" data-tipo="${t}">${t === 'entrada' ? 'Entrada' : t === 'saida' ? 'Saída' : 'Conta fixa'}</button>`).join('')}
    </div>` : ''}
    <label class="campo"><span>Descrição</span><input type="text" name="desc" value="${esc(ehFixa && x.nome !== undefined ? x.nome : x.desc || '')}" placeholder="${ehEntrada ? 'Ex: Troca de óleo — CG 160' : 'Ex: Compra de peças'}"></label>
    <div class="grade g3">
      <label class="campo"><span id="rot-valor">${dividido ? 'Valor da 1ª forma (R$)' : 'Valor (R$)'}</span><input type="number" name="valor" step="0.01" min="0" value="${esc(x.valor ?? '')}" data-digitar="total-2f"></label>
      <label class="campo"><span>Data</span><input type="date" name="data" value="${esc(x.data || dataPadrao)}"></label>
      <label class="campo"><span>Hora</span><input type="time" name="hora" value="${esc(x.hora || (editando ? '' : horaAgora()))}"></label>
    </div>
    ${!ehFixa ? `<div class="grade g2">
      ${!ehEntrada ? `<label class="campo"><span>Categoria</span><select name="cat">${cats.map(c => `<option ${(x.cat || 'Outros') === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : ''}
      <label class="campo"><span>Forma de pagamento</span>${forma('formaPgto', x.formaPgto)}</label>
    </div>
    <label class="check"><input type="checkbox" name="dividir" data-mudar="dividir" ${dividido ? 'checked' : ''}> Pago em 2 formas</label>
    <div class="grade g2" id="segunda-forma" ${dividido ? '' : 'hidden'}>
      <label class="campo"><span>Valor da 2ª forma (R$)</span><input type="number" name="valor2" step="0.01" min="0" value="${esc(x.valor2 ?? '')}" data-digitar="total-2f"></label>
      <label class="campo"><span>2ª forma</span>${forma('formaPgto2', x.formaPgto2)}</label>
      <div class="span-tudo dica-2f">Coloque em cada campo só a parte paga naquela forma. <b>Total do lançamento: <span id="total-2f">${moeda(num(x.valor) + num(x.valor2))}</span></b></div>
    </div>` : ''}
    ${!ehEntrada ? `<label class="check"><input type="checkbox" name="pago" ${x.pago ? 'checked' : ''}> Já está pago</label>` : ''}
    <input type="hidden" name="tipo" value="${tipo}"><input type="hidden" name="ref" value="${esc(ref || '')}">`;
  abrirModal({
    titulo, corpo,
    rodape: `${editando ? `<button class="btn btn-perigo" data-acao="excluir-lanc">${icone('lixo')} Excluir</button>` : ''}
      <div class="direita"><button class="btn" data-acao="fechar-modal">Cancelar</button><button class="btn btn-primario" data-acao="salvar-lanc">Salvar</button></div>`
  });
}

// Referência de um lançamento: mês|lista|posição|identidade.
// A identidade (o _id, ou o conteúdo para lançamentos antigos sem _id) garante que,
// se outro aparelho apagar ou incluir algo e a posição mudar, o app ache o item certo.
function idDe(x) {
  if (x && x._id) return 'i:' + x._id;
  const s = JSON.stringify(x || {}); let h = 5381;
  for (let k = 0; k < s.length; k++) h = ((h << 5) + h + s.charCodeAt(k)) | 0;
  return 'h:' + (h >>> 0).toString(36);
}
function refDe(m, t) { return `${m}|${t.lista}|${t.i}|${idDe(t.x)}`; }
function pegarRef(ref) {
  const [m, lista, i, id] = String(ref).split('|');
  const L = (S.dados[+m] || {})[lista] || [];
  if (!id || idDe(L[+i]) === id) return L[+i] ? { m: +m, lista, i: +i, x: L[+i] } : null;
  // a posição mudou: procura pela identidade em todos os meses e listas
  for (let mm = 0; mm < 12; mm++) for (const ls of ['entradas', 'variaveis', 'fixos']) {
    const arr = (S.dados[mm] || {})[ls] || [];
    const j = arr.findIndex(x => idDe(x) === id);
    if (j >= 0) return { m: mm, lista: ls, i: j, x: arr[j] };
  }
  return null;
}
const sumiu = () => { fecharModal(); erro('Esse lançamento foi alterado ou apagado em outro aparelho. Confira a lista e tente de novo.'); window.zlDesenhar(); };

function salvarLanc() {
  const f = lerForm(document.querySelector('.modal'));
  const editando = !!f.ref;
  if (!S.carregado) { erro('Ainda carregando os dados — tente em instantes.'); return; }
  if (!f.desc.trim()) { erro('Informe a descrição.'); return; }
  if (!(num(f.valor) > 0) && f.tipo !== 'fixa') { erro('Informe um valor.'); return; }
  const p = /^(\d{4})-(\d{2})-\d{2}$/.exec(f.data || '');
  if (p && +p[1] !== S.ano) { erro(`Essa data é de ${p[1]}. Troque o ano para ${p[1]} antes de lançar.`); return; }
  const mesDestino = p ? +p[2] - 1 : S.mes;

  // monta o item preservando campos que já existiam
  let item, origem = null;
  if (editando) { origem = pegarRef(f.ref); if (!origem) return sumiu(); item = origem.x; } else item = { _id: gerarId(f.tipo === 'entrada' ? 'e' : f.tipo === 'fixa' ? 'f' : 'v') };
  const listaDestino = f.tipo === 'entrada' ? 'entradas' : (f.tipo === 'fixa' && (!editando || origem.lista === 'fixos')) ? 'fixos' : 'variaveis';
  if (listaDestino === 'fixos') { item.nome = f.desc.trim(); delete item.desc; } else item.desc = f.desc.trim();
  item.valor = f.valor; item.data = f.data; item.hora = f.hora;
  if (listaDestino !== 'fixos') {
    item.formaPgto = f.formaPgto || '';
    if (f.tipo !== 'entrada') item.cat = f.cat || (f.tipo === 'fixa' ? 'Fixo' : 'Outros');
    if (f.dividir && num(f.valor2) > 0) { item.valor2 = f.valor2; item.formaPgto2 = f.formaPgto2 || ''; } else { delete item.valor2; delete item.formaPgto2; }
  }
  if (f.tipo === 'entrada') { if (item.pago === undefined) item.pago = true; } else item.pago = !!f.pago;

  if (editando) {
    if (origem.m !== mesDestino || origem.lista !== listaDestino) {
      const pos = S.dados[origem.m][origem.lista].indexOf(item);
      if (pos >= 0) S.dados[origem.m][origem.lista].splice(pos, 1);
      S.dados[mesDestino][listaDestino].push(item);
    }
  } else {
    S.dados[mesDestino][listaDestino].push(item);
    registrarLog(f.tipo === 'entrada' ? 'ENTRADA_ADICIONADA' : 'SAIDA_ADICIONADA', { mes: mesDestino, desc: item.desc || item.nome, valor: item.valor, data: item.data });
  }
  salvarLancamentos();
  fecharModal();
  if (mesDestino !== S.mes) { aviso('Lançado em ' + MESES[mesDestino] + ' (mês da data)'); S.mes = mesDestino; }
  else aviso(editando ? 'Lançamento atualizado' : 'Lançamento salvo');
  window.zlDesenhar();
}

async function excluirLanc() {
  const ref = document.querySelector('.modal [name=ref]').value;
  const o = pegarRef(ref);
  if (!o) return sumiu();
  if (!(await confirmar(`Excluir "${esc(o.x.desc || o.x.nome || 'lançamento')}" de ${moeda(num(o.x.valor) + num(o.x.valor2))}?`, { botao: 'Excluir', perigo: true }))) return;
  const atual = pegarRef(ref); // pode ter mudado enquanto a confirmação estava aberta
  if (!atual) return sumiu();
  S.dados[atual.m][atual.lista].splice(atual.i, 1);
  registrarLog('LANCAMENTO_REMOVIDO', { mes: o.m, desc: o.x.desc || o.x.nome, valor: o.x.valor, data: o.x.data });
  salvarLancamentos();
  aviso('Lançamento excluído');
  window.zlDesenhar();
}

// ── Ações ───────────────────────────────────────────────────────────
export const acoes = {
  'filtro-caixa': el => { filtro = el.dataset.f; if (filtro === 'entradas') cat = ''; window.zlDesenhar(); },
  'cat-caixa': el => { cat = cat === el.dataset.cat ? '' : el.dataset.cat; if (cat && filtro === 'entradas') filtro = 'todos'; window.zlDesenhar(); },
  'conferir-banco': () => { conferir = !conferir; window.zlDesenhar(); },
  'limpar-filtro-caixa': () => { filtro = 'todos'; cat = ''; termo = ''; window.zlDesenhar(); },
  'mes-ant': async () => { if (S.mes === 0) { await trocarAno(S.ano - 1); S.mes = 11; } else S.mes--; window.zlDesenhar(); },
  'mes-prox': async () => { if (S.mes === 11) { await trocarAno(S.ano + 1); S.mes = 0; } else S.mes++; window.zlDesenhar(); },
  'novo-lanc': el => modalLanc({ tipo: el.dataset.tipo }),
  'tipo-lanc': el => {
    const f = lerForm(document.querySelector('.modal'));
    modalLanc({ tipo: el.dataset.tipo, x: { desc: f.desc, valor: f.valor, data: f.data, hora: f.hora } });
  },
  'editar-lanc': el => { const o = pegarRef(el.dataset.ref); if (!o) return sumiu(); modalLanc({ tipo: o.lista === 'entradas' ? 'entrada' : (o.lista === 'fixos' || o.x.cat === 'Fixo') ? 'fixa' : 'saida', ref: el.dataset.ref, x: o.x }); },
  'salvar-lanc': salvarLanc,
  'excluir-lanc': excluirLanc,
  'copiar-fixas': () => {
    const r = copiarFixas(S.mes);
    if (r.erro) return erro(r.erro);
    if (!r.n) return aviso('As contas fixas já estão neste mês.');
    aviso(r.n + ' conta(s) fixa(s) copiada(s)'); window.zlDesenhar();
  },
  'csv-mes': () => {
    const linhas = [['Data', 'Hora', 'Tipo', 'Descrição', 'Categoria', 'Forma', 'Valor']];
    itensDoMes(S.mes).forEach(t => linhas.push([dataBR(t.x.data), t.x.hora || '', t.tipo, t.desc || '', t.x.cat || '', t.info, (t.tipo === 'entrada' ? '' : '-') + t.valor.toFixed(2).replace('.', ',')]));
    const csv = '﻿' + linhas.map(l => l.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `ZLMotos_${MESES[S.mes]}_${S.ano}.csv`; a.click();
  },
  'pdf-mes': () => relatorioMensalPDF(S.mes),
};
export const mudancas = {
  'cat-caixa': el => { cat = el.value; if (cat && filtro === 'entradas') filtro = 'todos'; window.zlDesenhar(); },
  'ano': async el => { await trocarAno(+el.value); window.zlDesenhar(); },
  'obs': el => { S.dados[S.mes].obs = el.value; if (salvarLancamentos()) aviso('Observação salva'); },
  'dividir': el => {
    document.getElementById('segunda-forma').hidden = !el.checked;
    const r = document.getElementById('rot-valor'); if (r) r.textContent = el.checked ? 'Valor da 1ª forma (R$)' : 'Valor (R$)';
  },
};
export const digitacao = {
  'total-2f': () => {
    const m = document.querySelector('.modal'), t = document.getElementById('total-2f');
    if (!m || !t) return;
    t.textContent = moeda(num(m.querySelector('[name="valor"]').value) + num(m.querySelector('[name="valor2"]').value));
  },
  'busca-caixa': el => {
    termo = el.value;
    clearTimeout(el._t);
    el._t = setTimeout(() => { const pos = el.selectionStart; delete el.dataset.semRedesenho; window.zlDesenhar(); const n = document.querySelector('[data-digitar="busca-caixa"]'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250);
  },
};
