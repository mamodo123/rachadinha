import { expect, it } from 'vitest'
import { canLock, canUnlock, skipLocked } from '../src/lock'
import { DEL } from '../src/store'
import type { Item, Split } from '../src/types'

const p = (id: string) => ({ id, name: id, color: 0, at: 0 })
const i = (id: string, x: Partial<Item>): Item => ({ id, name: id, cents: 1, date: '', at: 0, mode: 'equal', shares: {}, payers: {}, ...x })
const s: Split = { name: 't', createdAt: 0, receipts: {}, groups: {}, payments: {}, people: { a: p('a'), b: p('b') }, items: { x: i('x', { by: 'a', payers: { b: 1 } }), y: i('y', { payers: { b: 1 } }), z: i('z', {}) }, locks: { x: 'a', y: 'saiu' } }

it('quem trava e destrava', () => {
  expect([canLock(s, s.items.x, 'a'), canLock(s, s.items.x, 'b'), canLock(s, s.items.x)]).toEqual([true, false, false])
  expect([canLock(s, s.items.y, 'a'), canLock(s, s.items.y, 'b'), canLock(s, s.items.z, 'a')]).toEqual([false, true, true])
  expect([canUnlock(s, 'x', 'a'), canUnlock(s, 'x', 'b'), canUnlock(s, 'y', 'b'), canUnlock(s, 'y')]).toEqual([true, false, true, false])
})
it('mudança em lote pula os travados', () => {
  expect(skipLocked(s, { 'items.x': DEL, 'items.x.cat': 'c', 'items.z.cat': 'c', 'locks.x': DEL, name: 'n' })).toEqual({ patch: { 'items.z.cat': 'c', 'locks.x': DEL, name: 'n' }, skipped: 1 })
})
