import { describe, expect, it } from 'vitest'
import { allocate, compute, EXTRA, itemShares } from '../src/calc'
import { REST, type Item, type Split } from '../src/types'

const item = (id: string, cents: number, payer: string, shares: Record<string, number>, mode: Item['mode'] = 'equal'): Item =>
  ({ id, name: id, cents, date: '2026-01-01', at: 0, payers: { [payer]: cents }, shares, mode })
const split = (caps: Record<string, number | null>, items: Item[], payments: Split['payments'] = {}): Split => ({
  name: 't', createdAt: 0, locks: {}, receipts: {}, groups: {}, payments,
  people: Object.fromEntries(Object.entries(caps).map(([id, cap], i) => [id, { id, name: id, cap, color: i, at: i }])),
  items: Object.fromEntries(items.map(i => [i.id, i])),
})
const all = { a: 1, b: 1, c: 1 }

describe('divisão', () => {
  it('não perde centavos', () => {
    expect(Object.values(allocate(1000, all)).sort()).toEqual([333, 333, 334])
  })
  it('valor fixo + resto', () => {
    expect(itemShares(item('x', 10000, 'a', { a: 2000, b: REST, c: REST }, 'exact'))).toEqual({ a: 2000, b: 4000, c: 4000 })
  })
  it('partes e porcentagem', () => {
    expect(itemShares(item('x', 6000, 'a', { a: 1, b: 2 }, 'parts'))).toEqual({ a: 2000, b: 4000 })
    expect(itemShares(item('x', 6000, 'a', { a: 25, b: 75 }, 'percent'))).toEqual({ a: 1500, b: 4500 })
  })
})

describe('limite por pessoa', () => {
  it('parte 0 participa sem pagar, nem recebe excedente do item', () => {
    for (const mode of ['parts', 'exact', 'percent'] as const) {
      const r = compute(split({ a: 1000, b: null, c: null }, [item('x', 10000, 'b', { a: 5000, b: 5000, c: 0 }, mode)]))
      expect(r.pending).toEqual([])
      expect([r.people.a.owes, r.people.b.owes, r.people.c.owes]).toEqual([1000, 9000, 0])
    }
    expect(itemShares(item('x', 9000, 'a', { a: 0, b: REST, c: REST }, 'exact'))).toEqual({ b: 4500, c: 4500 })
  })
  it('excedente vai para quem dividiu o item', () => {
    const r = compute(split({ a: 5000, b: null, c: null, d: null }, [item('janta', 30000, 'b', all), item('taxi', 2000, 'd', { d: 1 })]))
    expect(r.people.a.owes).toBe(5000)
    expect(r.people.b.owes).toBe(12500)
    expect(r.people.c.owes).toBe(12500)
    expect(r.people.d.owes).toBe(2000)
  })
  it('item individual acima do limite sobra para os demais', () => {
    const r = compute(split({ a: 5000, b: null }, [item('x', 8000, 'b', { a: 1 }), item('y', 1000, 'b', { b: 1 })]))
    expect(r.people.a.owes).toBe(5000)
    expect(r.shares[EXTRA]).toEqual({ b: 3000 })
  })
  it('limites em cascata', () => {
    const r = compute(split({ a: 1000, b: 11000, c: null }, [item('x', 30000, 'c', all)]))
    expect([r.people.a.owes, r.people.b.owes, r.people.c.owes]).toEqual([1000, 10000 + 1000, 18000])
  })
  it('todos limitados: avisa o que faltou e o pagador absorve', () => {
    const r = compute(split({ a: 1000, b: 1000 }, [item('x', 5000, 'b', { a: 1, b: 1 })]))
    expect(r.uncovered).toBe(3000)
    expect(r.transfers).toEqual([{ from: 'a', to: 'b', cents: 1000 }])
  })
})

it('pendentes ficam fora e pagamento quita', () => {
  const s = split({ a: null, b: null }, [item('x', 1000, 'a', { a: 1, b: 1 }), item('y', 900, 'a', {})])
  expect(compute(s).pending.map(i => i.id)).toEqual(['y'])
  expect(compute(s).transfers).toEqual([{ from: 'b', to: 'a', cents: 500 }])
  s.payments.p = { id: 'p', from: 'b', to: 'a', cents: 500, at: 0 }
  expect(compute(s).transfers).toEqual([])
})

it('invariantes em 3000 divisões aleatórias', () => {
  let seed = 42
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n
  for (let t = 0; t < 3000; t++) {
    const ids = ['a', 'b', 'c', 'd', 'e'].slice(0, 2 + rnd(4))
    const items = Array.from({ length: 1 + rnd(8) }, (_, i) => {
      const mode = (['equal', 'parts', 'percent', 'exact'] as const)[rnd(4)]
      const sh: Record<string, number> = {}
      ids.forEach(k => { if (rnd(2)) sh[k] = mode === 'equal' ? 1 : mode === 'exact' ? (rnd(2) ? REST : 1 + rnd(5000)) : 1 + rnd(9) })
      return item('i' + i, 1 + rnd(20000), ids[rnd(ids.length)], sh, mode)
    })
    const s = split(Object.fromEntries(ids.map(k => [k, rnd(3) ? null : rnd(9000)])), items)
    const r = compute(s), ps = Object.values(r.people)
    expect(ps.reduce((x, p) => x + p.owes, 0) + r.uncovered).toBe(r.total)
    expect(ps.reduce((x, p) => x + p.balance, 0)).toBe(0)
    for (const k of ids) if (s.people[k].cap != null) expect(r.people[k].owes).toBeLessThanOrEqual(s.people[k].cap!)
    for (const sh of Object.values(r.shares)) for (const v of Object.values(sh)) expect(v >= 0 && Number.isInteger(v)).toBe(true)
    const b = Object.fromEntries(ids.map(k => [k, r.people[k].balance]))
    r.transfers.forEach(x => { expect(x.cents).toBeGreaterThan(0); b[x.from] += x.cents; b[x.to] -= x.cents })
    expect(Object.values(b).every(v => v === 0)).toBe(true)
    expect(r.transfers.length).toBeLessThan(ids.length)
  }
})
