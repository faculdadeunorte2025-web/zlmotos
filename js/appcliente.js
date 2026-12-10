// Ligação com o APP DO CLIENTE (outro projeto Firebase: zl-motos-6a152).
// Daqui o orçamento vai para o app do cliente com um toque, e a aprovação
// feita pelo cliente no app volta sozinha para o orçamento deste sistema.
// Login: o mesmo e-mail/senha do Balcão do app (precisa estar na coleção "equipe" de lá).
// Versão 10.14.1 de propósito: fica separada do Firebase da ZL Motos (outro login, outro banco).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, collection, query, where, limit, getDocs, getDoc, setDoc, addDoc, updateDoc, doc, onSnapshot, serverTimestamp, arrayUnion, Timestamp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

export const APP_URL = 'https://zl-motos-6a152.web.app';
export const BALCAO_URL = APP_URL + '/balcao/';
const config = {
  apiKey: 'AIzaSyC4WgG9djNPj5YAsBSDL6cEf2Qp0y9mihY',
  authDomain: 'zl-motos-6a152.firebaseapp.com',
  projectId: 'zl-motos-6a152',
  storageBucket: 'zl-motos-6a152.firebasestorage.app',
  messagingSenderId: '34541836574',
  appId: '1:34541836574:web:b8868c27be4330e4dc110f'
};

// estado: 'carregando' | 'desligado' | 'sem-acesso' | 'ok' | 'erro'
export const APP = { estado: 'carregando', email: '', atendimentos: [], erro: '' };
let app, auth, db, parar = null, avisar = () => {}, aoAprovar = () => {};

export function iniciarAppCliente(aoMudar, quandoAprovar) {
  if (app) return;
  avisar = aoMudar || avisar;
  aoAprovar = quandoAprovar || aoAprovar;
  app = initializeApp(config, 'zl-app-cliente');
  auth = getAuth(app); db = getFirestore(app);
  onAuthStateChanged(auth, async u => {
    if (parar) { parar(); parar = null; }
    APP.atendimentos = [];
    if (!u) { APP.estado = 'desligado'; APP.email = ''; return avisar(); }
    APP.email = u.email || '';
    try {
      const eq = await getDoc(doc(db, 'equipe', u.uid));
      if (!eq.exists()) { APP.estado = 'sem-acesso'; APP.erro = 'Este login não está na equipe do app (código ' + u.uid + ').'; return avisar(); }
    } catch (e) { APP.estado = 'erro'; APP.erro = 'Não consegui conferir o acesso ao app.'; return avisar(); }
    // Só os atendimentos que saíram deste sistema
    parar = onSnapshot(query(collection(db, 'atendimentos'), where('origem', '==', 'sistema')), s => {
      APP.atendimentos = s.docs.map(d => ({ id: d.id, ...d.data() }));
      APP.estado = 'ok'; APP.erro = '';
      APP.atendimentos.forEach(a => { if (a.aprovacao && a.origemOrcamentoId) aoAprovar(a); });
      avisar();
    }, e => { APP.estado = 'erro'; APP.erro = e.code === 'permission-denied' ? 'Sem permissão no app do cliente.' : 'Não foi possível ler o app do cliente.'; avisar(); });
  });
}

export const entrarAppCliente = (email, senha) => signInWithEmailAndPassword(auth, email, senha);
export const sairAppCliente = () => signOut(auth);
export const atendimentoDo = orcId => APP.atendimentos.find(a => a.origemOrcamentoId === orcId) || null;

// Celular no formato +5517999999999 (o app do cliente usa esse formato)
export function telefoneE164(t) {
  const n = String(t || '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return n.length >= 10 && n.length <= 11 ? '+55' + n : '';
}
export const linkAcesso = codigo => APP_URL + '/#acesso=' + codigo;

function novoCodigo() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const v = crypto.getRandomValues(new Uint32Array(14));
  return Array.from(v, x => letras[x % letras.length]).join('');
}
async function codigoDoTelefone(tel, nome) {
  const s = await getDocs(query(collection(db, 'acessos'), where('telefone', '==', tel), limit(1)));
  if (!s.empty) return s.docs[0].id;
  const c = novoCodigo();
  await setDoc(doc(db, 'acessos', c), { telefone: tel, clienteNome: nome || '', criadoEm: serverTimestamp(), criadoPor: APP.email });
  return c;
}

// Itens do orçamento daqui → itens do app (peça e mão de obra viram linhas separadas, valor à vista)
export function itensParaApp(linhas) {
  const itens = [];
  linhas.forEach(l => {
    if (l.peca > 0) itens.push({ tipo: 'Peça', nome: l.desc || 'Peça', qtd: 1, valor: l.peca, opcional: false, ref: l.i });
    if (l.mao > 0) itens.push({ tipo: 'Mão de obra', nome: (l.desc || 'Serviço') + (l.peca > 0 ? ' (mão de obra)' : ''), qtd: 1, valor: l.mao, opcional: false, ref: l.i });
  });
  return itens;
}

// Manda (ou reenvia) o orçamento para o app. Devolve { id, codigo }.
// d = { orcId, cliente, telefone, veiculo, placa, km, itens (formato do app), previsao }
export async function mandarParaApp(d) {
  if (APP.estado !== 'ok') throw new Error('Entre no app do cliente em Ajustes primeiro.');
  const tel = telefoneE164(d.telefone);
  if (!tel) throw new Error('Celular do cliente inválido. Use DDD + número.');
  if (!d.itens.length) throw new Error('O orçamento não tem itens com valor.');
  const placa = String(d.placa || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || ('SEMPLACA' + String(d.orcId).slice(-6).toUpperCase());
  const codigo = await codigoDoTelefone(tel, d.cliente);
  await setDoc(doc(db, 'motos', placa), { placa, modelo: d.veiculo || '', km: Number(d.km) || 0, telefone: tel, clienteNome: d.cliente || '', atualizadoEm: serverTimestamp() }, { merge: true });
  const agora = Timestamp.now();
  const texto = 'Orçamento enviado pelo sistema.';
  const existente = atendimentoDo(d.orcId);
  if (existente) {
    await updateDoc(doc(db, 'atendimentos', existente.id), {
      codigoAcesso: codigo, telefone: tel, clienteNome: d.cliente || '', modelo: d.veiculo || '', placa, motoId: placa,
      itens: d.itens, decisoes: {}, aprovacao: null, status: 'aguardando', previsao: d.previsao || existente.previsao || '',
      orcamentoEnviadoEm: serverTimestamp(),
      historico: arrayUnion({ status: 'aguardando', em: agora, texto: 'Orçamento atualizado e reenviado pelo sistema.', por: APP.email })
    });
    return { id: existente.id, codigo };
  }
  const ref = await addDoc(collection(db, 'atendimentos'), {
    origem: 'sistema', origemOrcamentoId: d.orcId, codigoAcesso: codigo,
    motoId: placa, placa, modelo: d.veiculo || '', km: Number(d.km) || 0, telefone: tel, clienteNome: d.cliente || '',
    status: 'aguardando', entradaEm: serverTimestamp(), orcamentoEnviadoEm: serverTimestamp(), previsao: d.previsao || '', problema: '',
    recado: '', recadoDe: '', fotos: [], itens: d.itens, decisoes: {}, aprovacao: null,
    historico: [
      { status: 'recebida', em: agora, texto: 'Moto recebida na oficina.', por: APP.email },
      { status: 'aguardando', em: agora, texto, por: APP.email }
    ],
    criadoPor: APP.email
  });
  return { id: ref.id, codigo };
}

// Pagou no sistema → moto entregue no app, com a garantia de 90 dias contando
export async function marcarEntregue(id, valorFinal) {
  const garantia = Timestamp.fromDate(new Date(Date.now() + 90 * 864e5));
  await updateDoc(doc(db, 'atendimentos', id), {
    status: 'entregue', entregueEm: serverTimestamp(), garantiaAte: garantia, valorFinal: Number(valorFinal) || 0,
    historico: arrayUnion({ status: 'entregue', em: Timestamp.now(), texto: 'Moto entregue. Garantia de 90 dias.', por: APP.email })
  });
}

// Login único: depois de entrar no sistema, tenta ligar o app com o mesmo e-mail/senha (se for diferente, fica pelo Ajustes)
export async function tentarLoginUnico(email, senha) {
  for (let i = 0; i < 40 && APP.estado === 'carregando'; i++) await new Promise(r => setTimeout(r, 250));
  if (APP.estado !== 'desligado' || !email || !senha) return false;
  try { await signInWithEmailAndPassword(auth, email, senha); return true; } catch (e) { return false; }
}

// O que o cliente decidiu: { aprovados: [itens], recusados: [itens] }
export function decisaoDoCliente(a) {
  const itens = a.itens || [], dec = a.decisoes || {};
  const escolha = i => dec[i] || (itens[i].opcional ? 'nao' : 'sim');
  return { aprovados: itens.filter((_, i) => escolha(i) !== 'nao'), recusados: itens.filter((_, i) => escolha(i) === 'nao') };
}
