import type { Patch } from './store'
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

/** Tira da mudança tudo que mexeria em item travado; o banco recusaria o lote inteiro. */
export function skipLocked(s: Split, p: Patch): { patch: Patch; skipped: number } {
  const hit = new Set<string>()
  const patch = Object.fromEntries(Object.entries(p).filter(([k]) => {
    const id = k.startsWith('items.') ? k.split('.')[1] : ''
    if (id && s.locks[id]) { hit.add(id); return false }
    return true
  }))
  return { patch, skipped: hit.size }
}
