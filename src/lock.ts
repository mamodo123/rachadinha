import { DEL, type Patch } from './store'
import type { Item, Split } from './types'

/** Quem adicionou trava. Itens de antes deste recurso não guardam o autor: vale quem pagou. */
export function canLock(s: Split, i: Item, me?: string): boolean {
  if (!me) return false
  if (i.by && s.people[i.by]) return i.by === me
  const payers = Object.keys(i.payers).filter(k => s.people[k])
  return !payers.length || payers.includes(me)
}
/** Só quem travou destrava, a não ser que a pessoa tenha saído da divisão. */
export const canUnlock = (s: Split, id: string, me?: string) => !!me && (s.locks[id] === me || !s.people[s.locks[id]])

/**
 * Ajusta uma mudança às travas. Itens travados por outros saem dela, senão o banco recusaria tudo.
 * Nos travados por mim, `open` destrava antes e a própria mudança trava de novo: o firestore.rules
 * não sabe quem está gravando, então só aceita mexer em item que já esteja destravado.
 */
export function withLocks(s: Split, p: Patch, me?: string): { patch: Patch; open: Patch; skipped: number } {
  const others = new Set<string>(), open: Patch = {}, relock: Patch = {}
  const patch = Object.fromEntries(Object.entries(p).filter(([k, v]) => {
    const id = k.startsWith('items.') ? k.split('.')[1] : ''
    if (!id || !s.locks[id]) return true
    if (!canUnlock(s, id, me)) { others.add(id); return false }
    open[`locks.${id}`] = DEL
    if (!(k === `items.${id}` && v === DEL)) relock[`locks.${id}`] = s.locks[id]
    return true
  }))
  return { patch: { ...relock, ...patch }, open, skipped: others.size }
}
