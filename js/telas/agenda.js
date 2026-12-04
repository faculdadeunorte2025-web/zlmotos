// Agenda: agendamentos de clientes, com lembrete por notificação e WhatsApp.
// Dados: zlmotos/{usuário}/dados/agendamentos_lista → { lista: [...] } (mesmo documento do módulo antigo).
import { S, salvarAgenda } from '../dados.js';
import { MESES, esc, dataBR, hojeISO, somaDias, isoData, gerarId, abrirModal, fecharModal, confirmar, aviso, erro, icone, lerForm, linkWhats, soNumeros } from '../util.js';
import { novoParaCliente } from './orcamentos.js';
import { LEMBRETES, LEMBRETE_PADRAO, estadoNotificacao, textoEstado, pedirPermissao, testar, ativo, inicioAg } from '../notificacoes.js';

export const TIPOS = ['Revisão geral', 'Troca de óleo', 'Freios', 'Pneus', 'Elétrica', 'Injeção eletrônica', 'Suspensão', 'Carburador', 'Relação / corrente', 'Orçamento', 'Outro'];
const STATUS = {
  agendado:   { txt: 'Agendado',   cls: '' },
  confirmado: { txt: 'Confirmado', cls: 'pos' },
  concluido:  { txt: 'Concluído',  cls: 'forte' },
  faltou:     { txt: 'Faltou',     cls: 'neg' },
  cancelado:  { txt: 'Cancelado',  cls: 'neg' },
};
const DIAS_CURTO = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

let diaSel = hojeISO();
let ultimoParam = null;

const statusDe = a => STATUS[a.status] ? a.status : 'agendado';
const porHora = (a, b) => String(a.hora || '').localeCompare(String(b.hora || ''));
const doDia = iso => S.agenda.filter(a => a && a.data === iso).sort(porHora);
const ativosDoDia = iso => doDia(iso).filter(ativo);
function segunda(iso) { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return isoData(d); }
const nomeDia = iso => new Date(iso + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
const primeiroNome = n => String(n || '').trim().split(' ')[0] || '';

// Contagem para o menu e para a tela inicial
export function pendentesHoje() {
  const agora = Date.now();
  return ativosDoDia(hojeISO()).filter(a => inicioAg(a).getTime() > agora - 30 * 60000);
}

function msgWhats(a) {
  const emp = S.empresa.nomeFantasia || 'ZL Motos';
  const quando = `${new Date(a.data + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}, às ${a.hora || '—'}`;
  const oque = [a.tipo, a.veiculo].filter(Boolean).join(' — ');
  const ola = `Olá${a.cliente ? ', ' + primeiroNome(a.cliente) : ''}! Aqui é da ${emp}.`;
  if (a.data === hojeISO()) return `${ola} Lembrando do seu horário hoje às ${a.hora || '—'}${oque ? ' (' + oque + ')' : ''}. Te esperamos!`;
  if (statusDe(a) === 'agendado') return `${ola} Seu horário ficou marcado para ${quando}${oque ? ' (' + oque + ')' : ''}. Pode confirmar pra gente?`;
  return `${ola} Passando para lembrar do seu horário: ${quando}${oque ? ' (' + oque + ')' : ''}. Até lá!`;
}

// ── Tela ────────────────────────────────────────────────────────────
export function tela(param) {
  // ir('agenda', '2026-12-05') abre direto naquele dia (usado pela busca)
  if (param !== ultimoParam) { ultimoParam = param; if (/^\d{4}-\d{2}-\d{2}$/.test(param || '')) diaSel = param; }
  const hoje = hojeISO(), amanha = somaDias(1), seg = segunda(diaSel), segHoje = segunda(hoje);
  const semana = Array.from({ length: 7 }, (_, i) => somaDias(i, new Date(seg + 'T12:00:00')));
  const fimSemanaHoje = somaDias(6, new Date(segHoje + 'T12:00:00'));
  const naSemana = S.agenda.filter(a => ativo(a) && a.data >= hoje && a.data <= fimSemanaHoje).length;
  const aConfirmar = S.agenda.filter(a => ativo(a) && statusDe(a) === 'agendado' && a.data >= hoje).length;
  const lista = doDia(diaSel);
  const proximos = S.agenda.filter(a => ativo(a) && a.data > hoje && a.data !== diaSel && a.data <= somaDias(14))
    .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora)).slice(0, 12);
  const notif = estadoNotificacao();

  return `
  <div class="cabecalho">
    <div><h1>Agenda</h1><div class="sub">${pendentesHoje().length ? pendentesHoje().length + ' horário(s) ainda hoje' : 'Nenhum horário pendente hoje'}</div></div>
    <div class="acoes">
      ${notif === 'granted' ? `<button class="btn btn-icone" data-acao="ag-testar" title="Notificações ativadas · tocar para testar">${icone('sino')}</button>` : ''}
      <button class="btn btn-primario" data-acao="ag-novo">${icone('mais')} Novo agendamento</button>
    </div>
  </div>

  ${notif !== 'granted' ? `<div class="faixa ag-faixa">
    <span style="flex:1">${notif === 'default' ? 'Ative as notificações neste aparelho para ser avisado antes de cada horário.' : esc(textoEstado())}</span>
    ${notif === 'default' ? `<button class="btn btn-p btn-primario" data-acao="ag-notif">${icone('sino')} Ativar notificações</button>` : ''}</div>` : ''}

  ${!S.agendaCarregada ? '<div class="faixa neg">Não consegui carregar a agenda do servidor. Nada foi apagado — tentando de novo…</div>' : ''}

  <div class="indicadores">
    <div class="indicador clicavel" data-acao="ag-dia" data-d="${hoje}"><div class="rotulo">Hoje</div><div class="valor">${ativosDoDia(hoje).length}</div></div>
    <div class="indicador clicavel" data-acao="ag-dia" data-d="${amanha}"><div class="rotulo">Amanhã</div><div class="valor">${ativosDoDia(amanha).length}</div></div>
    <div class="indicador"><div class="rotulo">Até domingo</div><div class="valor">${naSemana}</div></div>
    <div class="indicador"><div class="rotulo">Esperando confirmação</div><div class="valor">${aConfirmar}</div></div>
  </div>

  <div class="caixa">
    <div class="caixa-titulo">
      <div class="nav-mes">
        <button class="btn btn-icone btn-p" data-acao="ag-semana" data-n="-7" title="Semana anterior">${icone('esq')}</button>
        <span class="nome" style="min-width:0">${MESES[+diaSel.slice(5, 7) - 1]} ${diaSel.slice(0, 4)}</span>
        <button class="btn btn-icone btn-p" data-acao="ag-semana" data-n="7" title="Próxima semana">${icone('dir')}</button>
      </div>
      ${diaSel !== hoje ? `<button class="btn btn-p" data-acao="ag-dia" data-d="${hoje}">Hoje</button>` : ''}
    </div>
    <div class="ag-semana">${semana.map((d, i) => {
      const n = ativosDoDia(d).length;
      return `<button class="ag-dia ${d === diaSel ? 'ativo' : ''} ${d === hoje ? 'hoje' : ''} ${d < hoje ? 'passado' : ''}" data-acao="ag-dia" data-d="${d}">
        <span class="ag-dia-nome">${DIAS_CURTO[i]}</span><span class="ag-dia-num">${+d.slice(8)}</span><span class="ag-dia-qtd">${n ? n : ''}</span></button>`;
    }).join('')}</div>

    <div class="dia" style="text-transform:none"><span>${diaSel === hoje ? 'Hoje · ' : diaSel === amanha ? 'Amanhã · ' : ''}${nomeDia(diaSel)}</span>
      <button class="btn btn-p btn-fantasma" data-acao="ag-novo" data-d="${diaSel}">${icone('mais')} Agendar neste dia</button></div>
    <div class="lista">${lista.length ? lista.map(a => linha(a)).join('') : `<div class="vazio" style="margin-top:12px">Nenhum agendamento ${diaSel === hoje ? 'hoje' : 'neste dia'}.</div>`}</div>
  </div>

  ${proximos.length ? `<div class="caixa"><div class="caixa-titulo"><h2>Próximos 14 dias</h2></div><div class="lista">
    ${proximos.map(a => linha(a, true)).join('')}</div></div>` : ''}`;
}

function linha(a, comData) {
  const s = statusDe(a), st = STATUS[s], passou = inicioAg(a).getTime() < Date.now();
  const inativo = s === 'cancelado' || s === 'faltou' || s === 'concluido';
  let rapida = '';
  if (s === 'agendado' && !passou) rapida = `<button class="btn btn-p" data-acao="ag-status" data-id="${esc(a.id)}" data-s="confirmado">${icone('check')} Confirmar</button>`;
  else if (!inativo && passou) rapida = `<button class="btn btn-p" data-acao="ag-status" data-id="${esc(a.id)}" data-s="concluido">${icone('check')} Concluir</button>`;
  const tel = soNumeros(a.telefone);
  return `
  <div class="linha ag-linha ${inativo ? 'ag-inativo' : ''}">
    <div class="ag-hora mono">${comData ? `<small>${dataBR(a.data).slice(0, 5)}</small>` : ''}${esc(a.hora || '—')}</div>
    <div class="principal clicavel" data-acao="ag-editar" data-id="${esc(a.id)}">
      <div class="titulo">${esc(a.cliente || 'Sem nome')}${a.tipo ? ` <span class="mudo" style="font-weight:400">· ${esc(a.tipo)}</span>` : ''}</div>
      <div class="meta">${esc([a.veiculo, a.placa, a.telefone, a.obs].filter(Boolean).join(' · ') || 'Toque para ver')}</div>
    </div>
    <span class="etiqueta ${st.cls} esconder-celular">${st.txt}</span>
    ${tel && !inativo ? `<a class="btn btn-p btn-icone" href="${linkWhats(a.telefone, msgWhats(a))}" target="_blank" rel="noopener" title="Mandar mensagem no WhatsApp">${icone('whats')}</a>` : ''}
    ${rapida}
  </div>`;
}

// ── Formulário ──────────────────────────────────────────────────────
function proximaHoraLivre(data) {
  const usadas = new Set(ativosDoDia(data).map(a => a.hora));
  let h = 8;
  if (data === hojeISO()) h = Math.max(8, new Date().getHours() + 1);
  for (; h <= 18; h++) { const x = String(h).padStart(2, '0') + ':00'; if (!usadas.has(x)) return x; }
  return '08:00';
}

export function novoAgendamento(cli, data) {
  let d = data || diaSel;
  if (d < hojeISO()) d = hojeISO();
  modal({
    cliente: (cli && cli.nome) || '', telefone: (cli && cli.tel) || '', veiculo: (cli && cli.veic) || '', placa: (cli && cli.placa) || '',
    clienteId: (cli && cli.cadastrado !== false && cli.id) || '', data: d, hora: proximaHoraLivre(d), tipo: '', lembrete: LEMBRETE_PADRAO, status: 'agendado',
  });
}

function modal(a) {
  const novo = !a.id;
  const campo = (n, rot, tipo = 'text', extra = '') => `<label class="campo"><span>${rot}</span><input type="${tipo}" name="${n}" value="${esc(a[n] || '')}" ${extra}></label>`;
  const lem = a.lembrete === undefined || a.lembrete === '' ? LEMBRETE_PADRAO : String(a.lembrete);
  abrirModal({
    titulo: novo ? 'Novo agendamento' : 'Agendamento', largo: true,
    corpo: `<div class="grade g2" id="form-ag">
      <label class="campo span-tudo relativo"><span>Cliente</span>
        <input type="text" name="cliente" value="${esc(a.cliente || '')}" autocomplete="off" placeholder="Digite para buscar nos clientes" data-digitar="ag-cliente">
        <div class="sugestoes" id="ag-sug" hidden></div></label>
      ${campo('telefone', 'Telefone (WhatsApp)', 'tel')}
      <label class="campo"><span>Serviço</span><input type="text" name="tipo" list="ag-tipos" value="${esc(a.tipo || '')}" placeholder="Ex: Troca de óleo">
        <datalist id="ag-tipos">${TIPOS.map(t => `<option value="${esc(t)}">`).join('')}</datalist></label>
      ${campo('veiculo', 'Moto')}${campo('placa', 'Placa')}
      ${campo('data', 'Data', 'date')}${campo('hora', 'Hora', 'time', 'step="900"')}
      <label class="campo"><span>Avisar (notificação)</span><select name="lembrete">${LEMBRETES.map(([v, t]) => `<option value="${v}" ${lem === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo"><span>Situação</span><select name="status">${Object.keys(STATUS).map(k => `<option value="${k}" ${statusDe(a) === k ? 'selected' : ''}>${STATUS[k].txt}</option>`).join('')}</select></label>
      <label class="campo span-tudo"><span>Observação</span><textarea name="obs" placeholder="Ex: cliente vai deixar a moto de manhã">${esc(a.obs || '')}</textarea></label>
      <input type="hidden" name="id" value="${esc(a.id || '')}"><input type="hidden" name="clienteId" value="${esc(a.clienteId || '')}">
      <div class="span-tudo" id="ag-conflito"></div>
    </div>`,
    rodape: `<div class="acoes">${!novo ? `<button class="btn btn-perigo" data-acao="ag-excluir" data-id="${esc(a.id)}">${icone('lixo')} Excluir</button>
        <button class="btn" data-acao="ag-orcamento" data-id="${esc(a.id)}">Fazer orçamento</button>` : ''}</div>
      <div class="direita"><button class="btn" data-acao="fechar-modal">Cancelar</button><button class="btn btn-primario" data-acao="ag-salvar">Salvar</button></div>`,
  });
}

function lerFormAg() {
  const f = lerForm(document.getElementById('form-ag'));
  ['cliente', 'telefone', 'veiculo', 'placa', 'tipo', 'obs'].forEach(k => { f[k] = String(f[k] || '').trim(); });
  f.placa = f.placa.toUpperCase();
  return f;
}

// ── Ações ───────────────────────────────────────────────────────────
async function gravarEAvisar(msg) {
  try { await salvarAgenda(); if (msg) aviso(msg); }
  catch (e) { console.error(e); erro('Não salvou a agenda. Verifique a internet.'); }
  window.zlDesenhar();
}

export const acoes = {
  'ag-novo': el => novoAgendamento(null, el.dataset.d),
  'ag-dia': el => { diaSel = el.dataset.d; window.zlDesenhar(); },
  'ag-semana': el => { diaSel = somaDias(+el.dataset.n, new Date(diaSel + 'T12:00:00')); window.zlDesenhar(); },
  'ag-notif': async () => { await pedirPermissao(); window.zlDesenhar(); },
  'ag-testar': () => testar(),
  'ag-editar': el => { const a = S.agenda.find(x => x.id === el.dataset.id); if (a) modal(a); },
  'ag-escolher-cli': el => {
    const c = S.clientes.find(x => x.id === el.dataset.id), f = document.getElementById('form-ag');
    if (!c || !f) return;
    const por = (n, v) => { const i = f.querySelector(`[name="${n}"]`); if (i && v) i.value = v; };
    por('cliente', c.nome); por('telefone', c.tel); por('veiculo', c.veic); por('placa', c.placa); por('clienteId', c.id);
    document.getElementById('ag-sug').hidden = true;
  },
  'ag-salvar': async () => {
    const f = lerFormAg();
    if (!f.cliente) return erro('Informe o nome do cliente.');
    if (!f.data || !f.hora) return erro('Informe a data e a hora.');
    const conflito = S.agenda.find(x => x.id !== f.id && ativo(x) && x.data === f.data && x.hora === f.hora);
    if (conflito && (f.status === 'agendado' || f.status === 'confirmado')) {
      const ok = await confirmar(`Já tem <b>${esc(conflito.cliente || 'um agendamento')}</b> em ${dataBR(f.data)} às ${esc(f.hora)}. Salvar mesmo assim?`, { botao: 'Salvar mesmo assim' });
      if (!ok) { modal(Object.assign({}, S.agenda.find(x => x.id === f.id) || {}, f)); return; }
    }
    const i = S.agenda.findIndex(x => x.id === f.id);
    const agora = new Date().toISOString();
    if (i >= 0) {
      Object.assign(S.agenda[i], f, { atualizadoEm: agora });
    } else {
      f.id = gerarId('ag'); f.criadoEm = agora;
      S.agenda.push(f);
    }
    diaSel = f.data;
    fecharModal();
    await gravarEAvisar(i >= 0 ? 'Agendamento salvo' : `Agendado: ${dataBR(f.data)} às ${f.hora}`);
    if (i < 0 && estadoNotificacao() === 'default') aviso('Dica: ative as notificações na Agenda para ser avisado antes do horário.', 'ok', 5000);
  },
  'ag-status': async el => {
    const a = S.agenda.find(x => x.id === el.dataset.id); if (!a) return;
    a.status = el.dataset.s; a.atualizadoEm = new Date().toISOString();
    await gravarEAvisar(STATUS[a.status].txt);
  },
  'ag-excluir': async el => {
    const a = S.agenda.find(x => x.id === el.dataset.id); if (!a) return;
    if (!(await confirmar(`Excluir o agendamento de <b>${esc(a.cliente || 'sem nome')}</b> (${dataBR(a.data)} às ${esc(a.hora || '—')})?`, { botao: 'Excluir', perigo: true }))) return;
    S.agenda = S.agenda.filter(x => x.id !== a.id);
    await gravarEAvisar('Agendamento excluído');
  },
  'ag-orcamento': el => {
    const a = S.agenda.find(x => x.id === el.dataset.id); if (!a) return;
    fecharModal();
    const cad = a.clienteId && S.clientes.find(c => c.id === a.clienteId);
    novoParaCliente(cad || { nome: a.cliente, tel: a.telefone, veic: a.veiculo, placa: a.placa });
  },
};

export const digitacao = {
  'ag-cliente': el => {
    const f = document.getElementById('form-ag'), box = document.getElementById('ag-sug');
    if (f) { const h = f.querySelector('[name="clienteId"]'); if (h) h.value = ''; }
    const q = el.value.trim().toLowerCase(), n = soNumeros(q);
    const sug = q.length < 2 ? [] : S.clientes.filter(c => (c.nome || '').toLowerCase().includes(q) || (n.length >= 3 && soNumeros(c.tel).includes(n)) || (c.placa || '').toLowerCase().includes(q)).slice(0, 8);
    box.hidden = !sug.length;
    box.innerHTML = sug.map(c => `<button type="button" data-acao="ag-escolher-cli" data-id="${esc(c.id)}"><b>${esc(c.nome)}</b> <span class="mudo">${esc([c.tel, c.veic, c.placa].filter(Boolean).join(' · '))}</span></button>`).join('');
  },
};
