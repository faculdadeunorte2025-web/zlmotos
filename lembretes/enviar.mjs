// Envia as notificações da agenda da ZL Motos, mesmo com o app fechado.
// Roda no GitHub Actions a cada 5 minutos (.github/workflows/lembretes.yml).
//
// Para cada usuário em zlmotos/{uid}:
//   - lê os aparelhos inscritos (coleção push) e a agenda (dados/agendamentos_lista);
//   - manda o lembrete de cada agendamento no tempo escolhido nele;
//   - manda o resumo do dia (a partir das 7h, uma vez por dia);
//   - guarda o que já mandou em dados/push_enviados (para não repetir);
//   - grava dados/push_status (o app usa para saber que o servidor está rodando).
//
// Segredos (GitHub → Settings → Secrets and variables → Actions):
//   VAPID_PUBLICA / VAPID_PRIVADA → chaves do Web Push
// Acesso ao Firebase: sem chave. O GitHub prova quem é (OIDC) e o Google libera a conta
// lembretes-robo@zl-motos (Workload Identity Federation, configurado no Cloud Shell).
// FIREBASE_SERVICE_ACCOUNT (JSON) ainda funciona, se um dia preferir usar chave.
// A hora é de Brasília (TZ=America/Sao_Paulo no workflow).
import { Firestore } from '@google-cloud/firestore';
import webpush from 'web-push';

const { FIREBASE_SERVICE_ACCOUNT, VAPID_PUBLICA, VAPID_PRIVADA } = process.env;
if (!VAPID_PUBLICA || !VAPID_PRIVADA) {
  // Sem os segredos ainda: sai sem erro (para o GitHub não mandar e-mail de falha a cada 5 min)
  console.warn('Robô desligado: cadastre VAPID_PUBLICA e VAPID_PRIVADA nos segredos do repositório.');
  process.exit(0);
}
// Sem FIREBASE_SERVICE_ACCOUNT: usa o login sem chave que o passo google-github-actions/auth preparou
const db = FIREBASE_SERVICE_ACCOUNT
  ? new Firestore({ projectId: 'zl-motos', credentials: JSON.parse(FIREBASE_SERVICE_ACCOUNT) })
  : new Firestore({ projectId: 'zl-motos' });
webpush.setVapidDetails('mailto:contato@zlmotos.com.br', VAPID_PUBLICA, VAPID_PRIVADA);

const ATIVOS = new Set(['agendado', 'confirmado']);
const LEMBRETE_PADRAO = 60;
const HORA_RESUMO = 7;
const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? 0 : n; };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ativo = a => a && ATIVOS.has(a.status || 'agendado') && a.data;
const inicio = a => new Date(`${a.data}T${a.hora || '08:00'}:00`); // hora local (TZ do processo)

async function enviarPara(aparelhos, msg) {
  const mortos = [];
  let ok = 0;
  for (const ap of aparelhos) {
    try {
      await webpush.sendNotification({ endpoint: ap.endpoint, keys: ap.keys }, JSON.stringify(msg), { TTL: 3600, urgency: 'high' });
      ok++;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) mortos.push(ap.ref); // inscrição vencida
      else console.warn('Falha ao enviar para', ap.id, e.statusCode || e.message);
    }
  }
  await Promise.all(mortos.map(r => r.delete()));
  return ok;
}

async function processarUsuario(uidRef) {
  const uid = uidRef.id;
  const pushSnap = await uidRef.collection('push').get();
  const aparelhos = pushSnap.docs.map(d => ({ id: d.id, ref: d.ref, ...d.data() })).filter(a => a.endpoint && a.keys);
  const statusRef = uidRef.collection('dados').doc('push_status');
  if (!aparelhos.length) return;

  const [agSnap, envSnap] = await Promise.all([
    uidRef.collection('dados').doc('agendamentos_lista').get(),
    uidRef.collection('dados').doc('push_enviados').get(),
  ]);
  const agenda = ((agSnap.exists && agSnap.data().lista) || []).filter(ativo);
  const enviados = (envSnap.exists && envSnap.data().mapa) || {};
  const agora = new Date(), t = agora.getTime(), hoje = iso(agora);
  let novos = 0;

  // Resumo do dia
  const kResumo = 'resumo_' + hoje;
  if (agora.getHours() >= HORA_RESUMO && !enviados[kResumo]) {
    const doDia = agenda.filter(a => a.data === hoje).sort((a, b) => String(a.hora).localeCompare(String(b.hora)));
    enviados[kResumo] = t; novos++;
    if (doDia.length) {
      const p = doDia.find(a => inicio(a).getTime() > t) || doDia[0];
      await enviarPara(aparelhos, {
        titulo: `Agenda de hoje: ${doDia.length} horário${doDia.length > 1 ? 's' : ''}`,
        corpo: `Primeiro: ${p.hora || '—'} · ${p.cliente || 'Sem nome'}${p.tipo ? ' · ' + p.tipo : ''}`,
        tag: 'zl-resumo', url: './#agenda',
      });
    }
  }

  // Lembrete de cada agendamento
  for (const a of agenda) {
    const antes = num(a.lembrete === undefined || a.lembrete === '' ? LEMBRETE_PADRAO : a.lembrete);
    if (antes < 0) continue;
    const ini = inicio(a).getTime();
    if (isNaN(ini)) continue;
    if (t < ini - antes * 60000 || t > ini + 30 * 60000) continue;
    const chave = ['ag', a.id, a.data, a.hora, antes].join('_');
    if (enviados[chave]) continue;
    const falta = Math.round((ini - t) / 60000);
    const quando = falta <= 0 ? 'Agora' : falta < 60 ? `Em ${falta} min` : falta < 1440 ? `Em ${Math.round(falta / 60)} h` : 'Amanhã';
    const n = await enviarPara(aparelhos, {
      titulo: `${quando}: ${a.cliente || 'Agendamento'} às ${a.hora || '—'}`,
      corpo: [a.tipo, a.veiculo, a.placa].filter(Boolean).join(' · ') || 'Abra a agenda para ver',
      tag: 'zl-ag-' + a.id, url: './#agenda',
    });
    enviados[chave] = t; novos++;
    console.log(`uid ${uid.slice(0, 6)}…: lembrete ${a.id} → ${n} aparelho(s)`);
  }

  if (novos) {
    const lim = t - 10 * 86400000;
    Object.keys(enviados).forEach(k => { if (enviados[k] < lim) delete enviados[k]; });
    await uidRef.collection('dados').doc('push_enviados').set({ mapa: enviados, atualizadoEm: agora.toISOString() });
  }
  await statusRef.set({ ultimaExecucao: t, aparelhos: aparelhos.length }, { merge: true });
}

const usuarios = await db.collection('zlmotos').listDocuments();
for (const u of usuarios) {
  try { await processarUsuario(u); } catch (e) { console.error('Erro no usuário', u.id.slice(0, 6), e.message); }
}
console.log('Pronto:', usuarios.length, 'usuário(s) verificados em', new Date().toString());
process.exit(0);
