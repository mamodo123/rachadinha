import { firebaseConfig } from './config'
import type { Split } from './types'
import { newId } from './util'

export const DEL = Symbol('delete')
/** Caminhos com ponto ("items.abc.shares.xyz"): edições simultâneas não se atropelam. */
export type Patch = Record<string, unknown>
/** Uma ação no histórico. lines[0] é o resumo; by/name dizem quem a pessoa escolheu ser. */
export interface LogEntry { id: string; at: number; by?: string; name?: string; lines: string[] }
export type NewLog = Omit<LogEntry, 'id' | 'at'>
interface Store {
  watch(id: string, cb: (s: Split | null) => void, err: (e: Error) => void): () => void
  create(id: string, s: Split, log: NewLog): Promise<void>
  patch(id: string, p: Patch, log?: NewLog): Promise<void>
  watchLog(id: string, max: number, cb: (l: LogEntry[]) => void, err: (e: Error) => void): () => void
  remove(id: string): Promise<void>
}

export const isLocal = !firebaseConfig

const map = <T extends { id: string }>(o: Record<string, T> | undefined, fix: (v: T) => T) =>
  Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v && typeof v === 'object').map(([k, v]) => [k, fix({ ...v, id: k })]))

/** Qualquer um com o link escreve, então o que chega é completado antes de ir para a tela. */
function normalize(s: Partial<Split>): Split {
  const n = (v: unknown) => (Number.isFinite(v) ? Math.round(v as number) : 0)
  return {
    name: String(s.name ?? 'Sem nome'), createdAt: n(s.createdAt), note: s.note ? String(s.note) : undefined,
    people: map(s.people, p => ({ ...p, name: String(p.name ?? '?'), color: n(p.color), at: n(p.at) })),
    items: map(s.items, i => ({ ...i, name: String(i.name ?? 'Item'), cents: Math.max(0, n(i.cents)), at: n(i.at), date: String(i.date ?? ''), mode: i.mode ?? 'equal', payers: i.payers ?? {}, shares: i.shares ?? {} })),
    receipts: map(s.receipts, r => ({ ...r, name: String(r.name ?? 'Nota'), at: n(r.at) })),
    groups: map(s.groups, g => ({ ...g, name: String(g.name ?? 'Grupo'), at: n(g.at), members: g.members ?? {} })),
    payments: map(s.payments, p => ({ ...p, cents: Math.max(0, n(p.cents)), at: n(p.at) })),
    locks: Object.fromEntries(Object.entries(s.locks ?? {}).filter(([k, v]) => typeof v === 'string' && s.items?.[k])),
  }
}

function apply(doc: any, p: Patch) {
  for (const [path, v] of Object.entries(p)) {
    const ks = path.split('.'), last = ks.pop()!
    const o = ks.reduce((a, k) => (a[k] ??= {}), doc)
    if (v === DEL) delete o[last]; else o[last] = v
  }
  return doc
}
/** Como a divisão fica depois da mudança, sem gravar nada. */
export const preview = (s: Split, p: Patch) => normalize(apply(structuredClone(s), p))

const readLog = (id: string): LogEntry[] => JSON.parse(localStorage.getItem(`racha:log:${id}`) ?? '[]')
const addLog = (id: string, l: NewLog) => localStorage.setItem(`racha:log:${id}`, JSON.stringify([{ ...l, id: newId(), at: Date.now() }, ...readLog(id)].slice(0, 1000)))

const localStore: Store = {
  watch(id, cb) {
    const key = `racha:split:${id}`
    const read = () => { const v = localStorage.getItem(key); cb(v ? normalize(JSON.parse(v)) : null) }
    const on = (e: Event) => { if (!(e instanceof StorageEvent) || e.key === key) read() }
    read()
    addEventListener('storage', on); addEventListener('racha', on)
    return () => { removeEventListener('storage', on); removeEventListener('racha', on) }
  },
  watchLog(id, max, cb) {
    const read = () => cb(readLog(id).slice(0, max))
    read(); addEventListener('storage', read); addEventListener('racha', read)
    return () => { removeEventListener('storage', read); removeEventListener('racha', read) }
  },
  async create(id, s, log) { localStorage.setItem(`racha:split:${id}`, JSON.stringify(s)); addLog(id, log) },
  async patch(id, p, log) {
    const key = `racha:split:${id}`, doc = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!doc) throw new Error('Divisão não encontrada')
    localStorage.setItem(key, JSON.stringify(apply(doc, p)))
    if (log) addLog(id, log)
    dispatchEvent(new Event('racha'))
  },
  async remove(id) { localStorage.removeItem(`racha:split:${id}`); localStorage.removeItem(`racha:log:${id}`); dispatchEvent(new Event('racha')) },
}

const cloud = firebaseConfig && (async () => {
  const [{ initializeApp }, f] = await Promise.all([import('firebase/app'), import('firebase/firestore')])
  const db = f.initializeFirestore(initializeApp(firebaseConfig!), {
    ignoreUndefinedProperties: true,
    localCache: f.persistentLocalCache({ tabManager: f.persistentMultipleTabManager() }),
  })
  if (import.meta.env.VITE_EMULATOR) f.connectFirestoreEmulator(db, '127.0.0.1', 8787)
  const ref = (id: string) => f.doc(db, 'splits', id), logs = (id: string) => f.collection(db, 'splits', id, 'log')
  // mudança e registro vão no mesmo lote: ou entram os dois, ou nenhum
  const batch = (id: string, log?: NewLog) => { const b = f.writeBatch(db); if (log) b.set(f.doc(logs(id)), { ...log, at: f.serverTimestamp() }); return b }
  return { f, ref, logs, batch }
})()

const cloudStore: Store = {
  watch(id, cb, err) {
    let off = () => {}, dead = false
    cloud!.then(({ f, ref }) => {
      if (dead) return
      off = f.onSnapshot(ref(id), { includeMetadataChanges: true }, s => {
        // offline e sem cache: ainda não dá para afirmar que não existe
        if (s.exists()) cb(normalize(s.data() as Split)); else if (!s.metadata.fromCache) cb(null)
      }, err)
    }).catch(err)
    return () => { dead = true; off() }
  },
  watchLog(id, max, cb, err) {
    let off = () => {}, dead = false
    cloud!.then(({ f, logs }) => {
      if (dead) return
      off = f.onSnapshot(f.query(logs(id), f.orderBy('at', 'desc'), f.limit(max)), s => cb(s.docs.map(d => {
        const v = d.data({ serverTimestamps: 'estimate' })
        return { id: d.id, at: v.at?.toMillis?.() ?? 0, by: v.by && String(v.by), name: v.name && String(v.name), lines: Array.isArray(v.lines) ? v.lines.map(String) : [] }
      })), err)
    }).catch(err)
    return () => { dead = true; off() }
  },
  async create(id, s, log) { const { ref, batch } = await cloud!; await batch(id, log).set(ref(id), s).commit() },
  async patch(id, p, log) {
    const { f, ref, batch } = await cloud!
    await batch(id, log).update(ref(id), Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === DEL ? f.deleteField() : v]))).commit()
  },
  async remove(id) {
    const { f, ref, logs, batch } = await cloud!
    await batch(id).delete(ref(id)).commit()
    // as regras só deixam apagar o histórico depois que a divisão some
    for (;;) {
      const l = await f.getDocsFromServer(f.query(logs(id), f.limit(400)))
      if (l.empty) return
      const b = batch(id)
      l.docs.forEach(d => b.delete(d.ref))
      await b.commit()
    }
  },
}

export const store = isLocal ? localStore : cloudStore

/** O que só interessa a este aparelho: divisões abertas e quem eu sou em cada uma. */
export interface Mine { id: string; name: string; me?: string; seen: number }
const MINE = 'racha:mine'
export const getMine = (): Mine[] => { try { return JSON.parse(localStorage.getItem(MINE) ?? '[]') } catch { return [] } }
export function saveMine(m: Partial<Mine> & { id: string }) {
  const l = getMine(), old = l.find(x => x.id === m.id)
  localStorage.setItem(MINE, JSON.stringify([{ name: '', ...old, seen: Date.now(), ...m }, ...l.filter(x => x.id !== m.id)]))
}
export const forgetMine = (id: string) => localStorage.setItem(MINE, JSON.stringify(getMine().filter(x => x.id !== id)))
