import { firebaseConfig } from './config'
import type { Split } from './types'

export const DEL = Symbol('delete')
/** Caminhos com ponto ("items.abc.shares.xyz"): edições simultâneas não se atropelam. */
export type Patch = Record<string, unknown>
interface Store {
  watch(id: string, cb: (s: Split | null) => void, err: (e: Error) => void): () => void
  create(id: string, s: Split): Promise<void>
  patch(id: string, p: Patch): Promise<void>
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
  }
}

const localStore: Store = {
  watch(id, cb) {
    const key = `racha:split:${id}`
    const read = () => { const v = localStorage.getItem(key); cb(v ? normalize(JSON.parse(v)) : null) }
    const on = (e: Event) => { if (!(e instanceof StorageEvent) || e.key === key) read() }
    read()
    addEventListener('storage', on); addEventListener('racha', on)
    return () => { removeEventListener('storage', on); removeEventListener('racha', on) }
  },
  async create(id, s) { localStorage.setItem(`racha:split:${id}`, JSON.stringify(s)) },
  async patch(id, p) {
    const key = `racha:split:${id}`, doc = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!doc) throw new Error('Divisão não encontrada')
    for (const [path, v] of Object.entries(p)) {
      const ks = path.split('.'), last = ks.pop()!
      const o = ks.reduce((a, k) => (a[k] ??= {}), doc)
      if (v === DEL) delete o[last]; else o[last] = v
    }
    localStorage.setItem(key, JSON.stringify(doc))
    dispatchEvent(new Event('racha'))
  },
  async remove(id) { localStorage.removeItem(`racha:split:${id}`); dispatchEvent(new Event('racha')) },
}

const cloud = firebaseConfig && (async () => {
  const [{ initializeApp }, f] = await Promise.all([import('firebase/app'), import('firebase/firestore')])
  const db = f.initializeFirestore(initializeApp(firebaseConfig!), {
    ignoreUndefinedProperties: true,
    localCache: f.persistentLocalCache({ tabManager: f.persistentMultipleTabManager() }),
  })
  if (import.meta.env.VITE_EMULATOR) f.connectFirestoreEmulator(db, '127.0.0.1', 8787)
  return { f, ref: (id: string) => f.doc(db, 'splits', id) }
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
  async create(id, s) { const { f, ref } = await cloud!; await f.setDoc(ref(id), s) },
  async patch(id, p) {
    const { f, ref } = await cloud!
    await f.updateDoc(ref(id), Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v === DEL ? f.deleteField() : v])))
  },
  async remove(id) { const { f, ref } = await cloud!; await f.deleteDoc(ref(id)) },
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
