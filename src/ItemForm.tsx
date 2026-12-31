import { useState } from 'react'
import { Lock, LockOpen, Minus, Plus } from 'lucide-react'
import { itemShares } from './calc'
import { REST, type Group, type Item, type Mode, type Person } from './types'
import { brl, fmtQty, newId, parseQty, plain, toCents, today } from './util'
import { Avatar, CatPicker, Chips, Money, Sheet } from './ui'

const num = (s: string) => { const n = Number(s.replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : 0 }

export function ItemForm({ item, lock, mayLock, onUnlock, inGroup, groups, people, me, cats, onSave, onDelete, onClose }: {
  item?: Item; /** nome de quem travou */ lock?: string; mayLock: boolean; onUnlock?: () => void; inGroup?: string; groups: Group[]; people: Person[]; me?: string; cats: string[]
  onSave: (i: Item, lock: boolean) => void; onDelete?: () => void; onClose: () => void
}) {
  const locked = lock !== undefined && !onUnlock
  const [willLock, setWillLock] = useState(false)
  const [groupId, setGroupId] = useState(item?.groupId ?? inGroup ?? '')
  const [name, setName] = useState(item?.name ?? '')
  const [price, setPrice] = useState(item ? plain(item.unit ?? item.cents) : '')
  const [qty, setQty] = useState(item?.qty?.replace(/\s*\p{L}+$/u, '') ?? '1')
  // nota importada traz o total da linha; item novo começa pelo preço de cada um
  const [per, setPer] = useState<'unit' | 'total'>(item && item.unit == null && item.qty ? 'total' : 'unit')
  const measure = item?.qty?.match(/\p{L}+$/u)?.[0] ?? 'un'
  const [date, setDate] = useState(item?.date || today())
  const [cat, setCat] = useState(item?.cat ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const [mode, setMode] = useState<Mode>(item?.mode ?? 'equal')
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(people.map(p => [p.id, item ? p.id in item.shares : inGroup ? p.id in (groups.find(g => g.id === inGroup)?.members ?? {}) : true])))
  // o texto de cada pessoa é guardado por modo, para trocar de aba sem misturar unidades
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(item?.shares ?? {}).map(([k, v]) =>
    [`${item!.mode}:${k}`, v === REST ? '' : item!.mode === 'exact' ? plain(v) : String(v).replace('.', ',')])))
  const firstPayers = Object.keys(item?.payers ?? {})
  const [multi, setMulti] = useState(firstPayers.length > 1)
  const [payer, setPayer] = useState(firstPayers[0] ?? (item ? '' : me ?? people[0]?.id ?? ''))
  const [paid, setPaid] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(item?.payers ?? {}).map(([k, v]) => [k, plain(v)])))

  const n = parseQty(qty), typed = toCents(price) ?? 0
  const cents = per === 'unit' ? Math.round(typed * n) : typed
  const step = (d: number) => setQty(fmtQty(Math.max(1, (n || 1) + d)))
  const val = (id: string) => vals[`${mode}:${id}`] ?? (mode === 'parts' ? '1' : '')
  const members = people.filter(p => on[p.id])
  const shares = Object.fromEntries(members.map(p => {
    const v = val(p.id)
    return [p.id, mode === 'equal' ? 1 : mode === 'exact' ? (v.trim() ? toCents(v) ?? 0 : REST) : num(v)]
  })) as Record<string, number>
  const invalid = mode !== 'equal' && members.find(p => { const v = val(p.id).trim(); return v && (mode === 'exact' ? toCents(v) === null : !/^\d+([.,]\d+)?$/.test(v)) })
  const total = Object.values(shares).reduce((a, v) => a + Math.max(0, v), 0)
  const hasRest = Object.values(shares).includes(REST)
  const paidSum = Object.values(paid).reduce((a, v) => a + (toCents(v) ?? 0), 0)

  let error = ''
  if (!name.trim()) error = 'Dê um nome ao item'
  else if (!n) error = 'Confira a quantidade'
  else if (!cents) error = 'Informe o valor'
  else if (multi && paidSum !== cents) error = paidSum < cents ? `Falta ${brl(cents - paidSum)} em quem pagou` : `Passou ${brl(paidSum - cents)} em quem pagou`
  else if (invalid) error = `Confira o valor de ${invalid.name}`
  else if (mode === 'parts' && members.length && !total) error = 'Alguém precisa ter uma parte maior que 0'
  else if (mode === 'percent' && members.length && Math.abs(total - 100) > 0.01) error = `As porcentagens somam ${total.toLocaleString('pt-BR')}%`
  else if (mode === 'exact' && total > cents) error = `Os valores passam ${brl(total - cents)} do total`
  else if (mode === 'exact' && members.length && !hasRest && total < cents) error = `Falta distribuir ${brl(cents - total)}`
  const preview = itemShares({ cents, mode, shares, id: item?.id ?? '' } as Item)

  const save = () => {
    if (error || locked) return
    const payers = multi ? Object.fromEntries(Object.entries(paid).map(([k, v]) => [k, toCents(v) ?? 0]).filter(([, v]) => v)) : payer ? { [payer]: cents } : {}
    onSave({ ...item, id: item?.id ?? newId(), at: item?.at ?? Date.now(), name: name.trim(), cents, qty: n === 1 && !item?.qty ? undefined : `${fmtQty(n)} ${measure}`, unit: per === 'unit' && n !== 1 ? typed : undefined, date, groupId: groupId || undefined, cat: cat.trim() || undefined, note: note.trim() || undefined, mode, shares, payers } as Item, willLock)
  }

  return <Sheet title={locked ? 'Item travado' : item ? 'Editar item' : 'Novo item'} onClose={onClose} foot={locked ? undefined : <>
    {onDelete && <button type="button" className="btn danger" onClick={() => confirm('Excluir este item?') && onDelete()}>Excluir</button>}
    <span className="foot-msg" role="status">{name || price ? error : ''}</span>
    <button type="button" className="btn primary" disabled={!!error} onClick={save}>Salvar</button></>}>
    {lock !== undefined && <div className="notice lock"><Lock /><span className="grow">{onUnlock ? 'Travado para os outros. Você pode mudar, e ele continua travado.' : <>Travado por <b>{lock}</b>. Só quem travou pode mudar.</>}</span>{onUnlock && <button type="button" className="btn small" onClick={onUnlock}><LockOpen />Destravar</button>}</div>}
    <fieldset className="form" disabled={locked}>
    <label className="field">Item<input value={name} maxLength={120} autoFocus={!item} placeholder="Ex.: Pizza" onChange={e => setName(e.target.value)} /></label>
    <div className="row2">
      <div className="field"><span>Quantidade</span><span className="stepper">
        <button type="button" aria-label="Diminuir quantidade" disabled={n <= 1} onClick={() => step(-1)}><Minus /></button>
        <input inputMode="decimal" aria-label="Quantidade" value={qty} onFocus={e => e.target.select()} onChange={e => setQty(e.target.value)} />
        <button type="button" aria-label="Aumentar quantidade" onClick={() => step(1)}><Plus /></button></span></div>
      <div className="field grow"><span>{n === 1 ? 'Valor' : per === 'unit' ? 'Valor de cada um' : 'Valor do total'}</span><Money label="Valor" value={price} onChange={setPrice} /></div>
    </div>
    {n !== 1 && <div className="qty-total"><Chips label="O valor digitado é" value={per} onChange={setPer} options={[['unit', 'De cada um'], ['total', 'Do total']]} />
      {!!cents && <p role="status">{per === 'unit' ? <>{fmtQty(n)} × {brl(typed)} = <b>{brl(cents)}</b></> : <>Total <b>{brl(cents)}</b>, {brl(Math.round(cents / n))} cada</>}</p>}</div>}

    {!!groups.length && <label className="field">Grupo<select value={groupId} onChange={e => {
      setGroupId(e.target.value)
      const g = groups.find(x => x.id === e.target.value)
      if (g) setOn(Object.fromEntries(people.map(p => [p.id, p.id in g.members])))
    }}><option value="">Nenhum</option>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}

    <fieldset><legend>Quem pagou</legend>
      {!multi ? <div className="chips">
        {people.map(p => <button type="button" key={p.id} aria-pressed={payer === p.id} onClick={() => setPayer(p.id)}><Avatar p={p} small />{p.name}</button>)}
        {people.length > 1 && <button type="button" onClick={() => { setMulti(true); setPaid(payer ? { [payer]: cents ? plain(cents) : '' } : {}) }}>Mais de uma pessoa</button>}
      </div> : <>
        {people.map(p => <div className="who" key={p.id}><Avatar p={p} small /><span className="grow">{p.name}</span>
          <Money label={`Quanto ${p.name} pagou`} value={paid[p.id] ?? ''} onChange={t => setPaid({ ...paid, [p.id]: t })} /></div>)}
        <button type="button" className="link" onClick={() => setMulti(false)}>Só uma pessoa pagou</button></>}
    </fieldset>

    <fieldset><legend>Quem participa</legend>
      <Chips label="Como dividir" value={mode} onChange={setMode} options={[['equal', 'Igual'], ['parts', 'Partes'], ['exact', 'Valor'], ['percent', '%']]} />
      <p className="hint">{{ equal: 'Todo mundo marcado paga o mesmo.', parts: 'Para unidades ou pesos: quem tomou 3 cervejas põe 3. Com 0, a pessoa consome mas não paga.', exact: 'Fixe o valor de quem quiser. Quem ficar em branco divide o resto, e quem ficar com 0 consome mas não paga.', percent: 'A soma precisa dar 100%. Com 0, a pessoa consome mas não paga.' }[mode]}
        {' '}<button type="button" className="link" onClick={() => setOn(Object.fromEntries(people.map(p => [p.id, members.length < people.length])))}>{members.length < people.length ? 'Marcar todos' : 'Desmarcar todos'}</button></p>
      {people.map(p => <div className={`who${on[p.id] ? '' : ' dim'}`} key={p.id}>
        <label className="grow check"><input type="checkbox" checked={!!on[p.id]} onChange={e => setOn({ ...on, [p.id]: e.target.checked })} /><Avatar p={p} small off={!on[p.id]} />{p.name}</label>
        {on[p.id] && mode === 'exact' && <Money label={`Valor de ${p.name}`} placeholder="resto" value={val(p.id)} onChange={t => setVals({ ...vals, [`exact:${p.id}`]: t })} />}
        {on[p.id] && (mode === 'parts' || mode === 'percent') && <input className="mini" inputMode="decimal" aria-label={`${mode === 'parts' ? 'Partes' : 'Porcentagem'} de ${p.name}`} value={val(p.id)} onChange={e => setVals({ ...vals, [`${mode}:${p.id}`]: e.target.value })} />}
        <output>{on[p.id] ? brl(preview[p.id] ?? 0) : ''}</output>
      </div>)}
      {!members.length && <p className="hint">Sem ninguém marcado, o item fica pendente: cada um pode se marcar depois na lista.</p>}
    </fieldset>

    <fieldset><legend>Tipo de gasto <small>opcional</small></legend><CatPicker value={cat} onChange={setCat} used={cats} /></fieldset>
    <div className="row2">
      <label className="field">Data<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <label className="field grow">Observação <input value={note} maxLength={300} placeholder="Opcional" onChange={e => setNote(e.target.value)} /></label>
    </div>
    {mayLock && lock === undefined && <label className="check"><input type="checkbox" checked={willLock} onChange={e => setWillLock(e.target.checked)} /><Lock /><span>Travar ao salvar<small>Só você muda valor, pagador e participantes até destravar.</small></span></label>}
    </fieldset>
  </Sheet>
}
