// Notificações da agenda.
// - Avisa X minutos antes de cada agendamento (o tempo é escolhido em cada um).
// - Mostra um resumo da agenda do dia na primeira vez que o app abre no dia.
// - Usa o service worker (sw.js) para a notificação aparecer no celular/computador,
//   e também um aviso dentro do app.
// Cada aparelho guarda o que já avisou (localStorage), para não repetir.
// Com o app FECHADO: o aparelho se inscreve no Web Push (coleção zlmotos/{uid}/push) e
// o robô do GitHub Actions (pasta lembretes/) manda as notificações. Enquanto o robô
// estiver rodando (dados/push_status recente), o app não repete a notificação do sistema.
import { S } from './dados.js';
import { gravarDireto, docColecao, ler, docUsuario } from './firebase.js';
import { aviso, hojeISO, num } from './util.js';

const ATIVOS = { agendado: 1, confirmado: 1 };
let reg = null;
let iniciado = false;
let pushAtivo = false;        // este aparelho está inscrito no servidor
let servidorEm = 0;           // última vez que o robô rodou (ms)

// Chave pública do Web Push (a privada fica só nos segredos do GitHub)
const VAPID_PUBLICA = 'BP-Jl0EGYHi8xmbjwAQU-5HbDp-vnP4yi_L8UT56PGuodTDJnDl5k-6MWWYJ01ohlh6_9pivIi-F_48_NQyTRfc';
export const servidorOk = () => pushAtivo && Date.now() - servidorEm < 20 * 60000;

export const LEMBRETES = [
  ['-1', 'Sem aviso'], ['0', 'Na hora'], ['15', '15 min antes'], ['30', '30 min antes'],
  ['60', '1 hora antes'], ['120', '2 horas antes'], ['1440', '1 dia antes'],
];
export const LEMBRETE_PADRAO = '60';

// ── Guarda local (o que este aparelho já avisou) ────────────────────
function lerAvisados() {
  try { return JSON.parse(localStorage.getItem('zl_ag_avisados') || '{}') || {}; } catch (e) { return {}; }
}
function marcarAvisado(chave) {
  try {
    const a = lerAvisados(); a[chave] = Date.now();
    // limpa marcas com mais de 10 dias
    const lim = Date.now() - 10 * 86400000;
    Object.keys(a).forEach(k => { if (a[k] < lim) delete a[k]; });
    localStorage.setItem('zl_ag_avisados', JSON.stringify(a));
  } catch (e) { /* sem localStorage: só não lembra */ }
}

// ── Permissão ───────────────────────────────────────────────────────
// 'granted' | 'denied' | 'default' | 'sem-suporte'
export function estadoNotificacao() {
  if (!('Notification' in window)) return 'sem-suporte';
  return Notification.permission;
}
export function textoEstado() {
  const e = estadoNotificacao();
  if (e === 'granted') return servidorOk() ? 'Ativadas neste aparelho, inclusive com o app fechado' : pushAtivo ? 'Ativadas neste aparelho. Com o app fechado ainda não: o servidor de lembretes não está rodando' : 'Ativadas neste aparelho (com o app aberto)';
  if (e === 'denied') return 'Bloqueadas no navegador. Libere em "Permissões do site" (cadeado ao lado do endereço) e recarregue.';
  if (e === 'sem-suporte') return 'Este navegador não mostra notificações. No iPhone, adicione o app à Tela de Início e abra por lá. Os avisos continuam aparecendo dentro do app.';
  return 'Desativadas neste aparelho';
}

export async function pedirPermissao() {
  if (!('Notification' in window)) { aviso(textoEstado(), 'erro', 6000); return 'sem-suporte'; }
  let r = Notification.permission;
  if (r === 'default') {
    try { r = await Notification.requestPermission(); } catch (e) { r = Notification.permission; }
  }
  if (r === 'granted') { await inscreverPush(); await notificar('Notificações ativadas', 'Você vai ser avisado antes de cada agendamento.', 'zl-teste', true); }
  else if (r === 'denied') aviso(textoEstado(), 'erro', 6000);
  return r;
}

export async function testar() {
  if (estadoNotificacao() !== 'granted') return pedirPermissao();
  await notificar('Teste da ZL Motos', 'Se você está vendo isso, as notificações funcionam neste aparelho.', 'zl-teste', true);
}

// ── Web Push (notificação com o app fechado) ────────────────────────
function chaveBytes(b64) {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const bin = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
function idAparelho(endpoint) {
  let h = 5381;
  for (let i = 0; i < endpoint.length; i++) h = ((h << 5) + h + endpoint.charCodeAt(i)) | 0;
  return 'ap_' + (h >>> 0).toString(36);
}
function nomeAparelho() {
  const u = navigator.userAgent;
  const so = /Android/i.test(u) ? 'Android' : /iPhone|iPad/i.test(u) ? 'iPhone/iPad' : /Windows/i.test(u) ? 'Windows' : /Mac/i.test(u) ? 'Mac' : /Linux/i.test(u) ? 'Linux' : 'Outro';
  const nav = /Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : '';
  return [so, nav].filter(Boolean).join(' · ');
}
export async function inscreverPush() {
  try {
    if (estadoNotificacao() !== 'granted' || !('PushManager' in window)) return false;
    const r = reg || await navigator.serviceWorker.ready;
    let sub = await r.pushManager.getSubscription();
    if (!sub) sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBytes(VAPID_PUBLICA) });
    const j = sub.toJSON();
    await gravarDireto(docColecao('push', idAparelho(j.endpoint)), {
      endpoint: j.endpoint, keys: j.keys, aparelho: nomeAparelho(), atualizadoEm: new Date().toISOString(),
    });
    pushAtivo = true;
    return true;
  } catch (e) { console.warn('Web Push indisponível', e); return false; }
}
async function lerStatusServidor() {
  try { const s = await ler(docUsuario('push_status')); servidorEm = s.exists() ? num(s.data().ultimaExecucao) : 0; }
  catch (e) { /* sem internet: mantém o último valor */ }
}

// ── Mostrar ─────────────────────────────────────────────────────────
// sempre = mostra a notificação do sistema mesmo se o servidor já manda (testes)
async function notificar(titulo, corpo, tag, sempre) {
  aviso(titulo + ' — ' + corpo, 'ok', 7000);
  if (estadoNotificacao() !== 'granted') return;
  if (!sempre && servidorOk()) return; // o servidor já mandou (ou vai mandar) esta
  const opcoes = { body: corpo, tag: tag, renotify: true, icon: 'icone.png', badge: 'icone.png', data: { url: './#agenda' }, vibrate: [200, 100, 200] };
  try {
    const r = reg || (navigator.serviceWorker && await navigator.serviceWorker.getRegistration());
    if (r && r.showNotification) { await r.showNotification(titulo, opcoes); return; }
  } catch (e) { console.warn('showNotification', e); }
  try { new Notification(titulo, opcoes); } catch (e) { console.warn('Notification', e); } // Android só aceita pelo service worker
}

// ── Verificação (a cada 30 s e ao voltar para o app) ────────────────
export const inicioAg = a => new Date(a.data + 'T' + (a.hora || '08:00') + ':00');
export const ativo = a => !!(a && ATIVOS[a.status || 'agendado'] && a.data);

function verificar() {
  if (!S.agendaCarregada || document.getElementById('app').hidden) return;
  const agora = Date.now(), hoje = hojeISO(), avisados = lerAvisados();

  // Resumo do dia (uma vez por dia, a partir das 7h)
  const doDia = S.agenda.filter(a => ativo(a) && a.data === hoje).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
  const kResumo = 'resumo_' + hoje;
  if (new Date().getHours() >= 7 && !avisados[kResumo]) {
    marcarAvisado(kResumo);
    if (doDia.length) {
      const p = doDia.find(a => inicioAg(a).getTime() > agora) || doDia[0];
      notificar(`Agenda de hoje: ${doDia.length} horário${doDia.length > 1 ? 's' : ''}`,
        `${inicioAg(p).getTime() > agora ? 'Próximo' : 'Primeiro'}: ${p.hora || '—'} · ${p.cliente || 'Sem nome'}${p.tipo ? ' · ' + p.tipo : ''}`, 'zl-resumo');
    }
  }

  // Lembrete antes de cada agendamento
  S.agenda.forEach(a => {
    if (!ativo(a)) return;
    const antes = num(a.lembrete === undefined || a.lembrete === '' ? LEMBRETE_PADRAO : a.lembrete);
    if (antes < 0) return;
    const ini = inicioAg(a).getTime();
    if (isNaN(ini)) return;
    const alvo = ini - antes * 60000;
    // janela: do horário do aviso até 30 min depois do início (não avisa coisa velha)
    if (agora < alvo || agora > ini + 30 * 60000) return;
    const chave = ['ag', a.id, a.data, a.hora, antes].join('_');
    if (avisados[chave]) return;
    marcarAvisado(chave);
    const falta = Math.round((ini - agora) / 60000);
    const quando = falta <= 0 ? 'Agora' : falta < 60 ? `Em ${falta} min` : falta < 1440 ? `Em ${Math.round(falta / 60)} h` : 'Amanhã';
    notificar(`${quando}: ${a.cliente || 'Agendamento'} às ${a.hora || '—'}`,
      [a.tipo, a.veiculo, a.placa].filter(Boolean).join(' · ') || 'Abra a agenda para ver', 'zl-ag-' + a.id);
  });
}

export async function iniciarNotificacoes() {
  if (iniciado) { verificar(); return; }
  iniciado = true;
  if ('serviceWorker' in navigator) {
    try { reg = await navigator.serviceWorker.register('sw.js'); }
    catch (e) { console.warn('Service worker não registrado', e); }
    // clique na notificação com o app já aberto → vai para a agenda
    navigator.serviceWorker.addEventListener('message', ev => {
      if (ev.data && ev.data.ir && window.zlIr) window.zlIr(ev.data.ir);
    });
  }
  await lerStatusServidor();
  if (estadoNotificacao() === 'granted') await inscreverPush();
  setInterval(lerStatusServidor, 5 * 60000);
  setInterval(verificar, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) verificar(); });
  setTimeout(verificar, 2500);
}
