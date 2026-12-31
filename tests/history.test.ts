import { expect, it } from 'vitest'
import { describe as tell } from '../src/history'
import { DEL, preview, type Patch } from '../src/store'
import type { Split } from '../src/types'

const base: Split = {
  name: 'Churras', createdAt: 0, locks: {}, receipts: {}, groups: {}, payments: {},
  people: { a: { id: 'a', name: 'Ana', color: 0, at: 0 }, b: { id: 'b', name: 'Bia', color: 1, at: 1 } },
  items: { x: { id: 'x', name: 'Pizza', cents: 6000, date: '2026-01-01', at: 0, mode: 'equal', shares: { a: 1, b: 1 }, payers: { a: 6000 } } },
}
// espaço não separável do pt-BR vira espaço comum para comparar
const run = (p: Patch, me = 'a') => tell(base, preview(base, p), me).map(s => s.replace(/\u00a0/g, ' '))

it('conta quem fez o quê', () => {
  expect(run({ 'items.x.shares.a': DEL })).toEqual(['se tirou de Pizza'])
  expect(run({ 'items.x.shares.a': DEL }, 'b')).toEqual(['tirou Ana de Pizza'])
  expect(run({ 'items.x': { ...base.items.x, cents: 7000, payers: { a: 7000 } } })).toEqual(['mudou o valor de Pizza: R$ 60,00 → R$ 70,00'])
  expect(run({ 'items.x.payers': { b: 6000 } })).toEqual(['mudou quem pagou Pizza: Ana → Bia'])
  expect(run({ 'items.x': { ...base.items.x, mode: 'parts', shares: { a: 0, b: 2 } } })).toEqual(['mudou a divisão de Pizza para partes', 'parte de Ana em Pizza: 0', 'parte de Bia em Pizza: 2'])
  expect(run({ 'items.x': DEL })).toEqual(['excluiu Pizza (R$ 60,00)'])
  expect(run({ 'people.b.cap': 5000 })).toEqual(['mudou o limite de Bia: sem limite → R$ 50,00'])
  expect(run({ 'people.c': { id: 'c', name: 'Caio', color: 2, at: 2 } }, 'c')).toEqual(['entrou na divisão'])
  expect(run({ 'payments.p': { id: 'p', from: 'b', to: 'a', cents: 3000, at: 0 } })).toEqual(['registrou que Bia pagou R$ 30,00 para Ana'])
  expect(run({ 'locks.x': 'a' })).toEqual(['travou Pizza'])
  expect(run({ 'items.x.name': 'Pizza', 'people.a.cap': null })).toEqual([])
  expect(Object.keys(base.items.x.shares)).toEqual(['a', 'b'])
})
it('nota grande é resumida', () => {
  const items = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`items.n${i}`, { ...base.items.x, id: `n${i}`, receiptId: 'r', cents: 100 }]))
  const l = run({ 'receipts.r': { id: 'r', name: 'Mercado', at: 0 }, ...items })
  expect(l[0]).toBe('importou a nota Mercado com 60 itens (R$ 60,00)')
  expect(l).toHaveLength(40)
  expect(l[39]).toBe('e mais 22 mudanças')
})
