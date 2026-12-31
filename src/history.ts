import { REST, type Item, type Person, type Split } from './types'
import { brl, fmtDate } from './util'

const MAX_LINES = 40
const clip = (s: string) => (s.length > 200 ? `${s.slice(0, 199)}…` : s)

function diff<T>(a: Record<string, T>, b: Record<string, T>) {
  return {
    added: Object.keys(b).filter(k => !(k in a)).map(k => b[k]),
    removed: Object.keys(a).filter(k => !(k in b)).map(k => a[k]),
    changed: Object.keys(b).filter(k => k in a && JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(k => [a[k], b[k]] as const),
  }
}

/** Conta em frases o que mudou entre dois estados. A primeira frase é o resumo da ação. */
export function describe(a: Split, b: Split, me?: string): string[] {
  const out: string[] = []
  const nm = (k: string) => b.people[k]?.name ?? a.people[k]?.name ?? '?'
  const names = (ks: string[]) => ks.map(nm).join(', ')
  const val = (s?: string) => (s ? `“${s}”` : 'vazio')
  const share = (i: Item, v: number) => (i.mode === 'exact' ? (v === REST ? 'resto' : brl(v)) : i.mode === 'percent' ? `${v}%` : String(v))
  const payers = (i: Item) => { const k = Object.keys(i.payers); return k.length > 1 ? k.map(x => `${nm(x)} ${brl(i.payers[x])}`).join(', ') : names(k) || 'ninguém' }
  const total = (l: Item[]) => brl(l.reduce((s, i) => s + i.cents, 0))
  const count = (l: Item[]) => `${l.length} ${l.length === 1 ? 'item' : 'itens'}`

  if (a.name !== b.name) out.push(`mudou o nome da divisão de “${a.name}” para “${b.name}”`)
  if ((a.note ?? '') !== (b.note ?? '')) out.push(b.note ? 'mudou as anotações da divisão' : 'apagou as anotações da divisão')

  const people = diff<Person>(a.people, b.people)
  for (const p of people.added) out.push(p.id === me ? 'entrou na divisão' : `adicionou ${p.name} à divisão`)
  for (const p of people.removed) out.push(`removeu ${p.name} da divisão`)
  for (const [x, y] of people.changed) {
    if (x.name !== y.name) out.push(`mudou o nome de ${x.name} para ${y.name}`)
    if ((x.cap ?? null) !== (y.cap ?? null)) out.push(`mudou o limite de ${y.name}: ${x.cap == null ? 'sem limite' : brl(x.cap)} → ${y.cap == null ? 'sem limite' : brl(y.cap)}`)
    if ((x.pix ?? '') !== (y.pix ?? '')) out.push(`${y.pix ? 'mudou' : 'apagou'} a chave Pix de ${y.name}`)
  }

  const items = diff(a.items, b.items), receipts = diff(a.receipts, b.receipts), groups = diff(a.groups, b.groups)
  const told = new Set<string>()
  for (const r of receipts.added) {
    const l = items.added.filter(i => i.receiptId === r.id)
    out.push(`importou a nota ${r.name} com ${count(l)} (${total(l)})`)
    l.forEach(i => { told.add(i.id); out.push(`${i.name}: ${brl(i.cents)}`) })
  }
  for (const r of receipts.removed) {
    const l = items.removed.filter(i => i.receiptId === r.id)
    out.push(`excluiu a nota ${r.name} com ${count(l)} (${total(l)})`)
    l.forEach(i => { told.add(i.id); out.push(`${i.name}: ${brl(i.cents)}`) })
  }
  for (const [x, y] of receipts.changed) {
    if (x.name !== y.name) out.push(`mudou o nome da nota ${x.name} para ${y.name}`)
    if ((x.note ?? '') !== (y.note ?? '')) out.push(`mudou a observação da nota ${y.name}: ${val(x.note)} → ${val(y.note)}`)
  }
  for (const g of groups.added) out.push(`criou o grupo ${g.name}`)
  for (const g of groups.removed) out.push(`desfez o grupo ${g.name}`)
  for (const [x, y] of groups.changed) {
    if (x.name !== y.name) out.push(`mudou o nome do grupo ${x.name} para ${y.name}`)
    membership(x.members, y.members, `no grupo ${y.name}`, `do grupo ${y.name}`)
  }

  for (const i of items.added) if (!told.has(i.id)) out.push(`adicionou ${i.name} (${brl(i.cents)}), pago por ${payers(i)}, para ${names(Object.keys(i.shares)) || 'ninguém ainda'}`)
  for (const i of items.removed) if (!told.has(i.id)) out.push(`excluiu ${i.name} (${brl(i.cents)})`)
  for (const [x, y] of items.changed) {
    const n = y.name
    if (x.name !== y.name) out.push(`mudou o nome de ${x.name} para ${y.name}`)
    if (x.cents !== y.cents) out.push(`mudou o valor de ${n}: ${brl(x.cents)} → ${brl(y.cents)}`)
    if ((x.qty ?? '') !== (y.qty ?? '')) out.push(`mudou a quantidade de ${n}: ${x.qty ?? '1 un'} → ${y.qty ?? '1 un'}`)
    // com um pagador só, o valor pago acompanha o preço e não é novidade
    if (payers(x) !== payers(y)) out.push(`mudou quem pagou ${n}: ${payers(x)} → ${payers(y)}`)
    membership(x.shares, y.shares, `em ${n}`, `de ${n}`)
    if (x.mode !== y.mode) out.push(`mudou a divisão de ${n} para ${{ equal: 'igual', parts: 'partes', exact: 'valores', percent: 'porcentagem' }[y.mode]}`)
    if (y.mode !== 'equal') for (const k in y.shares) if (k in x.shares && (x.mode !== y.mode || x.shares[k] !== y.shares[k])) out.push(`parte de ${nm(k)} em ${n}: ${x.mode === y.mode ? `${share(x, x.shares[k])} → ` : ''}${share(y, y.shares[k])}`)
    if ((x.cat ?? '') !== (y.cat ?? '')) out.push(`mudou o tipo de ${n}: ${val(x.cat)} → ${val(y.cat)}`)
    if ((x.note ?? '') !== (y.note ?? '')) out.push(`mudou a observação de ${n}: ${val(x.note)} → ${val(y.note)}`)
    if (x.date !== y.date) out.push(`mudou a data de ${n}: ${x.date ? fmtDate(x.date) : 'vazio'} → ${y.date ? fmtDate(y.date) : 'vazio'}`)
    if (x.groupId !== y.groupId) { const g = y.groupId && b.groups[y.groupId]; if (g) out.push(`pôs ${n} no grupo ${g.name}`); else if (x.groupId && b.groups[x.groupId]) out.push(`tirou ${n} do grupo ${b.groups[x.groupId].name}`) }
  }

  for (const k in b.locks) if (!(k in a.locks)) out.push(`travou ${b.items[k].name}`)
  for (const k in a.locks) if (!(k in b.locks) && b.items[k]) out.push(`destravou ${b.items[k].name}`)

  const pays = diff(a.payments, b.payments)
  for (const p of pays.added) out.push(`registrou que ${nm(p.from)} pagou ${brl(p.cents)} para ${nm(p.to)}`)
  for (const p of pays.removed) out.push(`desfez o pagamento de ${brl(p.cents)} de ${nm(p.from)} para ${nm(p.to)}`)

  const l = out.map(clip)
  return l.length > MAX_LINES ? [...l.slice(0, MAX_LINES - 1), `e mais ${l.length - MAX_LINES + 1} mudanças`] : l

  function membership(x: Record<string, number>, y: Record<string, number>, into: string, from: string) {
    const add = Object.keys(y).filter(k => !(k in x)), rem = Object.keys(x).filter(k => !(k in y))
    if (me && add.includes(me)) out.push(`se marcou ${into}`)
    if (me && rem.includes(me)) out.push(`se tirou ${from}`)
    const oa = add.filter(k => k !== me), or = rem.filter(k => k !== me)
    if (oa.length) out.push(`marcou ${names(oa)} ${into}`)
    if (or.length) out.push(`tirou ${names(or)} ${from}`)
  }
}
