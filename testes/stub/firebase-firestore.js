// Firestore falso compartilhado entre abas (cada aba = um aparelho): o "servidor" é o localStorage,
// avisos em tempo real via BroadcastChannel, atraso de rede aleatório e transações com trava.
const canal = new BroadcastChannel('fs');
const subs = [];
const lat = () => window.__lat ?? (40 + Math.random() * 120);
const atraso = () => new Promise(r => setTimeout(r, lat()));
const c = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
const srvGet = p => { const v = localStorage.getItem('srv:' + p); return v === null ? undefined : JSON.parse(v); };
const srvSet = (p, v) => localStorage.setItem('srv:' + p, JSON.stringify(v));
if (window.__store && !localStorage.getItem('srv:__init')) { Object.entries(window.__store).forEach(([k, v]) => srvSet(k, v)); localStorage.setItem('srv:__init', '1'); }
const chaves = () => Object.keys(localStorage).filter(k => k.startsWith('srv:') && k !== 'srv:__init').map(k => k.slice(4));
export const getFirestore = () => ({});
export const doc = (db, ...s) => ({ path: s.join('/'), id: s[s.length - 1] });
export const collection = (db, ...s) => ({ path: s.join('/'), col: true });
const snapDoc = p => { const d = srvGet(p); return { id: p.split('/').pop(), exists: () => d !== undefined, data: () => c(d), metadata: { hasPendingWrites: false } }; };
const snapCol = p => ({ docs: chaves().filter(k => k.startsWith(p + '/') && k.split('/').length === p.split('/').length + 1).map(snapDoc) });
const fire = path => subs.forEach(s => { if (s.ref.col ? path.startsWith(s.ref.path + '/') : s.ref.path === path) s.cb(s.ref.col ? snapCol(s.ref.path) : snapDoc(s.ref.path)); });
canal.onmessage = e => setTimeout(() => fire(e.data.path), lat());
const avisar = p => { canal.postMessage({ path: p }); setTimeout(() => fire(p), 5); };
export async function setDoc(ref, data, opts) { await atraso(); srvSet(ref.path, opts && opts.merge ? Object.assign({}, srvGet(ref.path), c(data)) : c(data)); avisar(ref.path); }
export async function getDoc(ref) { await atraso(); return snapDoc(ref.path); }
export async function getDocs(ref) { await atraso(); return snapCol(ref.path); }
export async function deleteDoc(ref) { await atraso(); localStorage.removeItem('srv:' + ref.path); avisar(ref.path); }
export function onSnapshot(ref, cb) { const s = { ref, cb }; subs.push(s); setTimeout(() => cb(ref.col ? snapCol(ref.path) : snapDoc(ref.path)), 20); return () => subs.splice(subs.indexOf(s), 1); }
// Transação: lê e grava de forma atômica (trava entre abas), com atraso de rede no meio
export async function runTransaction(db, fn) {
  return navigator.locks.request('fs-tx', async () => {
    const escritas = [];
    const tx = { get: async ref => { await atraso(); return snapDoc(ref.path); }, set: (ref, data, opts) => { escritas.push([ref.path, c(data), opts]); } };
    const r = await fn(tx); await atraso();
    escritas.forEach(([p, d, o]) => srvSet(p, o && o.merge ? Object.assign({}, srvGet(p), d) : d));
    escritas.forEach(([p]) => avisar(p));
    return r;
  });
}
