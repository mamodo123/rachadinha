import { REST, type Item, type Split } from './types'

const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h }
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0)

/** Divide um inteiro proporcionalmente aos pesos sem perder centavos (maiores restos). */
export function allocate(total: number, weights: Record<string, number>, seed = ''): Record<string, number> {
  const ids = Object.keys(weights).filter(k => weights[k] > 0)
  const w = ids.reduce((a, k) => a + weights[k], 0)
  const out: Record<string, number> = {}
  if (!ids.length || total <= 0) { ids.forEach(k => (out[k] = 0)); return out }
  let left = total
  const rest = ids.map(k => {
    const exact = (total * weights[k]) / w
    // tolerância evita que 2,9999999 vire 2
    out[k] = Math.floor(exact + 1e-9)
    left -= out[k]
    return { k, r: Math.max(0, exact - out[k]) }
  })
  // o seed faz o centavo que sobra não cair sempre na mesma pessoa
  rest.sort((a, b) => (Math.abs(b.r - a.r) > 1e-9 ? b.r - a.r : hash(seed + a.k) - hash(seed + b.k)))
  for (let i = 0; left > 0; i = (i + 1) % rest.length) { out[rest[i].k]++; left-- }
  return out
}

/** Quanto cada um consome de um item, antes dos limites pessoais. */
export function itemShares(item: Item): Record<string, number> {
  if (item.mode !== 'exact') return allocate(item.cents, item.shares, item.id)
  const fixed: Record<string, number> = {}, rest: Record<string, number> = {}
  for (const [k, v] of Object.entries(item.shares)) if (v === REST) rest[k] = 1; else if (v > 0) fixed[k] = v
  const f = sum(fixed)
  if (f >= item.cents || !Object.keys(rest).length) return allocate(item.cents, fixed, item.id)
  return { ...fixed, ...allocate(item.cents - f, rest, item.id) }
}

export interface PersonResult {
  /** consumo antes do limite */ consumed: number
  /** o que cabe à pessoa depois dos limites */ owes: number
  paid: number; sent: number; received: number
  /** parte que ninguém cobriu e ficou com quem pagou a conta */ absorbed: number
  /** > 0 tem a receber; < 0 tem a pagar */ balance: number
}
export interface Transfer { from: string; to: string; cents: number }
export interface Result {
  people: Record<string, PersonResult>
  shares: Record<string, Record<string, number>>
  /** itens fora da conta por falta de participante ou pagador */ pending: Item[]
  total: number; uncovered: number
  transfers: Transfer[]
}
/** Linha virtual: excedente de limites em itens que só a pessoa limitada consumiu. */
export const EXTRA = '_extra'

export function compute(split: Split): Result {
  const ids = Object.keys(split.people)
  const res: Result = { people: {}, shares: {}, pending: [], total: 0, uncovered: 0, transfers: [] }
  for (const id of ids) res.people[id] = { consumed: 0, owes: 0, paid: 0, sent: 0, received: 0, absorbed: 0, balance: 0 }
  const known = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([k]) => split.people[k]))

  for (const raw of Object.values(split.items)) {
    const item = { ...raw, shares: known(raw.shares) }
    const s = itemShares(item)
    const paid = allocate(item.cents, known(item.payers), item.id)
    if (sum(s) !== item.cents || sum(paid) !== item.cents) { res.pending.push(raw); continue }
    res.shares[item.id] = s
    res.total += item.cents
    for (const k in s) res.people[k].consumed += s[k]
    for (const k in paid) res.people[k].paid += paid[k]
  }

  applyCaps(split, res)

  for (const s of Object.values(res.shares)) for (const k in s) res.people[k].owes += s[k]
  for (const p of Object.values(split.payments)) {
    if (!split.people[p.from] || !split.people[p.to]) continue
    res.people[p.from].sent += p.cents
    res.people[p.to].received += p.cents
  }
  if (res.uncovered) {
    const a = allocate(res.uncovered, Object.fromEntries(ids.map(k => [k, res.people[k].paid])))
    for (const k in a) res.people[k].absorbed = a[k]
  }
  for (const p of Object.values(res.people)) p.balance = p.paid - p.owes - p.absorbed + p.sent - p.received
  res.transfers = suggest(Object.fromEntries(ids.map(k => [k, res.people[k].balance])))
  return res
}

/**
 * Quem passa do limite paga exatamente o limite. O excedente vai para quem dividiu os mesmos
 * itens; se ninguém dividiu, para os demais na proporção do que cada um já gasta.
 * Cada rodada trava ao menos uma pessoa, então o laço termina.
 */
function applyCaps(split: Split, res: Result) {
  const full = new Set<string>()
  const totals = () => {
    const t: Record<string, number> = {}
    for (const s of Object.values(res.shares)) for (const k in s) t[k] = (t[k] ?? 0) + s[k]
    return t
  }
  const free = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([k]) => !full.has(k)))
  for (;;) {
    const t = totals()
    const over = Object.values(split.people).filter(p => p.cap != null && !full.has(p.id) && (t[p.id] ?? 0) > p.cap)
    if (!over.length) return
    over.forEach(p => full.add(p.id))
    let pool = 0
    for (const p of over) {
      const mine: Record<string, number> = {}
      for (const [i, s] of Object.entries(res.shares)) if (s[p.id]) mine[i] = s[p.id]
      const cut = allocate(t[p.id] - p.cap!, mine, p.id)
      for (const [i, c] of Object.entries(cut)) {
        const s = res.shares[i]
        s[p.id] -= c
        const extra = i === EXTRA ? {} : allocate(c, free(s), i + p.id)
        if (sum(extra) === c) for (const k in extra) s[k] += extra[k]
        else pool += c
      }
    }
    if (!pool) continue
    const extra = allocate(pool, free(totals()), EXTRA)
    if (sum(extra) !== pool) { res.uncovered += pool; continue }
    const s = (res.shares[EXTRA] ??= {})
    for (const k in extra) s[k] = (s[k] ?? 0) + extra[k]
  }
}

/** Poucas transferências: casa valores idênticos e depois o maior devedor com o maior credor. */
export function suggest(balances: Record<string, number>): Transfer[] {
  const b = { ...balances }, out: Transfer[] = []
  const pay = (from: string, to: string, cents: number) => { out.push({ from, to, cents }); b[from] += cents; b[to] -= cents }
  for (const d in b) if (b[d] < 0) { const c = Object.keys(b).find(k => b[k] === -b[d]); if (c) pay(d, c, -b[d]) }
  for (;;) {
    const ks = Object.keys(b)
    const d = ks.reduce((a, k) => (b[k] < b[a] ? k : a), ks[0]), c = ks.reduce((a, k) => (b[k] > b[a] ? k : a), ks[0])
    if (!ks.length || b[d] >= 0 || b[c] <= 0) return out
    pay(d, c, Math.min(-b[d], b[c]))
  }
}
