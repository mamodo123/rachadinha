import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, Copy, ExternalLink, Layers, Lock, LockOpen, Pencil, Plus, QrCode, Search, Settings, Share2, Trash2, UserPlus } from 'lucide-react'
import { renderSVG } from 'uqr'
import { compute, EXTRA, type Result } from './calc'
import { describe } from './history'
import { History } from './HistoryTab'
import { DEL, forgetMine, getMine, isLocal, preview, saveMine, store, type Patch } from './store'
import { ImportNote } from './ImportNote'
import { GroupSheet } from './GroupSheet'
import { ItemForm } from './ItemForm'
import { canLock, canUnlock, withLocks } from './lock'
import { govUrl } from './nfce'
import type { Group, Item, Payment, Person, Receipt, Split } from './types'
import { brl, fmtDate, newId, plain, toCents } from './util'
import { Avatar, CatPicker, Chips, copy, Money, Sheet, toast } from './ui'

type Tab = 'items' | 'balances' | 'stats' | 'people' | 'history'
type Modal = { k: 'item'; id?: string; group?: string } | { k: 'group'; id?: string } | { k: 'import' | 'share' | 'who' | 'settings' | 'pay' } | { k: 'person' | 'receipt'; id: string }

export function SplitPage({ id }: { id: string }) {
  const [split, setSplit] = useState<Split | null>()
  const [err, setErr] = useState('')
  const [me, setMeState] = useState(() => getMine().find(m => m.id === id)?.me)
  const [skipWho, setSkipWho] = useState(false)
  const [tab, setTab] = useState<Tab>('items')
  const [modal, setModal] = useState<Modal>()
  useEffect(() => store.watch(id, setSplit, e => setErr(e.message)), [id])
  const name = split?.name
  useEffect(() => { if (name) { document.title = `${name} · Rachadinha`; saveMine({ id, name }) } }, [id, name])
  const r = useMemo(() => split && compute(split), [split])

  if (split === null || err) return <main className="home"><h1>{err ? 'Não deu para abrir' : 'Divisão não encontrada'}</h1><p>{err ? 'Confira sua conexão e recarregue a página.' : 'O link pode estar incompleto, ou a divisão foi apagada.'}</p><a className="btn" href="#/"><ArrowLeft />Início</a></main>
  if (!split || !r) return <main className="home"><p className="empty" role="status">Abrindo divisão…</p></main>

  const people = Object.values(split.people).sort((a, b) => a.at - b.at)
  const cats = [...new Set(Object.values(split.items).map(i => i.cat).filter(Boolean) as string[])]
  const meP = me ? split.people[me] : undefined
  const patch = (raw: Patch, as = meP) => {
    const { patch: p, open, skipped } = withLocks(split, raw, as?.id)
    if (skipped) toast(skipped === 1 ? '1 item travado ficou como estava' : `${skipped} itens travados ficaram como estavam`)
    if (!Object.keys(p).length) return
    const lines = describe(split, preview(split, p), as?.id)
    // as gravações saem na ordem, mesmo sem rede
    if (Object.keys(open).length) store.patch(id, open).catch(() => {})
    // nada mudou de fato (abriu e salvou igual): grava, mas não polui o histórico
    store.patch(id, p, lines.length ? { ...(as && { by: as.id, name: as.name }), lines } : undefined).catch(() => toast('Não consegui salvar. Confira a conexão e tente de novo.'))
  }
  const setMe = (pid: string) => { setMeState(pid); saveMine({ id, name: split.name, me: pid }); setSkipWho(true); setModal(undefined) }
  const addPerson = (n: string, joining = false) => {
    if (people.some(p => p.name.toLowerCase() === n.toLowerCase())) { toast(`Já existe ${n} nesta divisão`); return }
    const p: Person = { id: newId(), name: n, at: Date.now(), color: people.reduce((a, x) => Math.max(a, x.color + 1), 0) }
    patch({ [`people.${p.id}`]: p }, joining ? p : meP)
    return p.id
  }
  const close = () => setModal(undefined)
  const editing = modal?.k === 'item' && modal.id ? split.items[modal.id] : undefined
  const mine = meP && r.people[meP.id]

  return <div className="page">
    <header className="top">
      <a className="icon" href="#/" aria-label="Início"><ArrowLeft /></a>
      <h1>{split.name}</h1>
      <button className="icon" aria-label="Configurações" onClick={() => setModal({ k: 'settings' })}><Settings /></button>
      <button className="btn primary" onClick={() => setModal({ k: 'share' })}><Share2 />Convidar</button>
    </header>
    <aside>
      <section className="card receipt summary">
        <button className="me" onClick={() => setModal({ k: 'who' })}>{meP ? <><Avatar p={meP} /><span>Você é <b>{meP.name}</b><small>trocar</small></span></> : <span><b>Quem é você?</b><small>escolher</small></span>}</button>
        {mine && <div className="hero"><small>{mine.balance > 0 ? 'Você recebe' : mine.balance < 0 ? 'Você deve' : 'Tudo certo'}</small><strong className={mine.balance < 0 ? 'neg' : mine.balance > 0 ? 'pos' : ''}>{brl(Math.abs(mine.balance))}</strong></div>}
        <dl><div><dt>Total</dt><dd>{brl(r.total)}</dd></div>{mine && <><div><dt>Sua parte</dt><dd>{brl(mine.owes)}{meP.cap != null && <small> de no máx. {brl(meP.cap)}</small>}</dd></div><div><dt>Você pagou</dt><dd>{brl(mine.paid)}</dd></div></>}</dl>
      </section>
      {split.note && <p className="split-note">{split.note}</p>}
      {isLocal && <p className="notice warn">Modo local: só este navegador vê esta divisão.</p>}
    </aside>
    <nav className="tabs">{([['items', 'Itens'], ['balances', 'Acerto'], ['stats', 'Números'], ['people', 'Pessoas'], ['history', 'Histórico']] as [Tab, string][]).map(([k, t]) => <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{t}</button>)}</nav>
    <main>
      {tab === 'items' && <Items {...{ split, r, people, me: meP?.id, patch }} open={setModal} />}
      {tab === 'balances' && <Balances {...{ split, r, people, patch }} open={setModal} />}
      {tab === 'stats' && <Stats {...{ split, r, people }} />}
      {tab === 'people' && <People {...{ r, people, me: meP?.id }} add={addPerson} open={pid => setModal({ k: 'person', id: pid })} />}
      {tab === 'history' && <History {...{ id, split, people }} />}
    </main>
    {tab === 'items' && <div className="actions"><button className="btn" onClick={() => people.length ? setModal({ k: 'import' }) : setTab('people')}><QrCode />Ler nota</button><button className="btn primary" onClick={() => people.length ? setModal({ k: 'item' }) : setTab('people')}><Plus />Novo item</button></div>}

    {modal?.k === 'item' && (!modal.id || editing) && <ItemForm key={modal.id ?? 'new'} item={editing} inGroup={modal.group} groups={Object.values(split.groups)} people={people} me={meP?.id} cats={cats} onClose={close}
      lock={editing && split.locks[editing.id] ? split.locks[editing.id] === meP?.id ? 'você' : split.people[split.locks[editing.id]]?.name ?? 'alguém que saiu' : undefined}
      mayLock={editing ? canLock(split, editing, meP?.id) : !!meP}
      onUnlock={editing && canUnlock(split, editing.id, meP?.id) ? () => patch({ [`locks.${editing.id}`]: DEL }) : undefined}
      onSave={(i, lock) => { patch({ [`items.${i.id}`]: JSON.parse(JSON.stringify(editing ? i : { ...i, by: meP?.id })), ...(lock && meP && { [`locks.${i.id}`]: meP.id }) }); close() }}
      onDelete={editing && (() => { patch({ [`items.${editing.id}`]: DEL }); close() })} />}
    {modal?.k === 'group' && (!modal.id || split.groups[modal.id]) && <GroupSheet {...{ split, people, patch }} group={modal.id ? split.groups[modal.id] : undefined} onClose={close} />}
    {modal?.k === 'import' && <ImportNote people={people} me={meP?.id} cats={cats} receipts={Object.values(split.receipts)} onClose={close}
      onImport={(rec, items) => { patch(JSON.parse(JSON.stringify({ [`receipts.${rec.id}`]: rec, ...Object.fromEntries(items.map(i => [`items.${i.id}`, { ...i, by: meP?.id }])) }))); close(); toast(`${items.length} ${items.length === 1 ? 'item importado' : 'itens importados'}`) }} />}
    {modal?.k === 'share' && <Share name={split.name} onClose={close} />}
    {(modal?.k === 'who' || (!modal && !meP && !skipWho)) && <Who people={people} me={meP?.id} onPick={setMe} onAdd={n => { const p = addPerson(n, true); if (p) setMe(p) }} onClose={() => { setSkipWho(true); close() }} />}
    {modal?.k === 'person' && split.people[modal.id] && <PersonSheet {...{ split, r, patch }} p={split.people[modal.id]} onClose={close} />}
    {modal?.k === 'receipt' && split.receipts[modal.id] && <ReceiptSheet {...{ split, people, cats, patch, me: meP?.id }} rec={split.receipts[modal.id]} onClose={close} />}
    {modal?.k === 'pay' && <PaySheet people={people} me={meP?.id} onClose={close} onSave={p => { patch({ [`payments.${p.id}`]: p }); close() }} />}
    {modal?.k === 'settings' && <SettingsSheet split={split} patch={patch} onClose={close} onDelete={async () => {
      try { await store.remove(id); forgetMine(id); location.hash = '/' } catch { toast('Não consegui apagar') } }} />}
  </div>
}

type Ctx = { split: Split; r: Result; people: Person[]; patch: (p: Patch) => void }

function Items({ split, r, people, me, patch, open }: Ctx & { me?: string; open: (m: Modal) => void }) {
  const [q, setQ] = useState(''), [f, setF] = useState<'all' | 'mine' | 'pending'>('all')
  const pend = new Set(r.pending.map(i => i.id)), all = Object.values(split.items)
  const list = all.filter(i => (f === 'all' || (f === 'mine' ? !!me && me in i.shares : pend.has(i.id))) && `${i.name} ${i.cat ?? ''} ${i.note ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  list.sort((a, b) => a.at - b.at)
  const searching = f !== 'all' || !!q.trim()
  const groups = Object.values(split.groups).map(g => ({ g, items: list.filter(i => i.groupId === g.id) })).filter(x => x.items.length || !searching).sort((a, b) => b.g.at - a.g.at)
  const sections = new Map<string, Item[]>()
  for (const i of list) {
    if (i.groupId && split.groups[i.groupId]) continue
    const k = i.receiptId && split.receipts[i.receiptId] ? i.receiptId : ''
    sections.set(k, [...(sections.get(k) ?? []), i])
  }
  // avulsos primeiro, depois as notas mais recentes
  const sorted = [...sections].sort(([a], [b]) => (b ? split.receipts[b].at : Infinity) - (a ? split.receipts[a].at : Infinity))

  const toggleGroup = (g: Group) => {
    if (!me) return open({ k: 'who' })
    const v = me in g.members ? DEL : 1, p: Patch = { [`groups.${g.id}.members.${me}`]: v }
    for (const i of all) if (i.groupId === g.id && (i.mode === 'equal' || i.mode === 'parts') && (me in i.shares) === (v === DEL)) p[`items.${i.id}.shares.${me}`] = v
    patch(p)
  }
  const locker = (id: string) => split.people[split.locks[id]]?.name ?? 'alguém que saiu'
  const toggleLock = (i: Item) => {
    // travado por mim abre o item, que diz quem travou e tem o Destravar
    if (split.locks[i.id]) return canUnlock(split, i.id, me) ? open({ k: 'item', id: i.id }) : toast(`Travado por ${locker(i.id)}`)
    if (!me) return open({ k: 'who' })
    if (!canLock(split, i, me)) return toast(`Só ${(i.by && split.people[i.by] ? [i.by] : Object.keys(i.payers)).map(k => split.people[k]?.name).filter(Boolean).join(' ou ')} pode travar este item`)
    patch({ [`locks.${i.id}`]: me })
    toast(`${i.name} travado por você`)
  }
  const toggle = (i: Item) => {
    if (split.locks[i.id] && !canUnlock(split, i.id, me)) return toast(`Travado por ${locker(i.id)}`)
    if (!me) return open({ k: 'who' })
    if (i.mode !== 'equal' && i.mode !== 'parts') return open({ k: 'item', id: i.id })
    patch({ [`items.${i.id}.shares.${me}`]: me in i.shares ? DEL : 1 })
  }
  const row = (i: Item, g?: Group) => {
    const out = g ? people.filter(p => p.id in g.members && !(p.id in i.shares)) : []
    const free = people.filter(p => i.shares[p.id] === 0)
    const shut = !!split.locks[i.id] && !canUnlock(split, i.id, me)
    const who = people.filter(p => p.id in i.shares), pay = people.filter(p => p.id in i.payers), inIt = !!me && me in i.shares
    return <li key={i.id} className={pend.has(i.id) ? 'pending' : ''}>
      <button className="item" onClick={() => open({ k: 'item', id: i.id })}>
        <span className="l1"><b>{i.name}</b><span>{brl(i.cents)}</span></span>
        <span className="l2"><span>{pay.length ? `${pay.map(p => p.name).join(' e ')} pagou` : 'Sem pagador'}{i.qty && ` · ${i.unit ? `${i.qty.replace(/\s*\p{L}+$/u, '')} × ${brl(i.unit)}` : i.qty}`}{i.cat && ` · ${i.cat}`}{i.date && !(i.receiptId && !g) && ` · ${fmtDate(i.date)}`}</span>{inIt && r.shares[i.id] && <span>você {brl(r.shares[i.id][me!] ?? 0)}</span>}</span>
        {i.note && <span className="l2 note">{i.note}</span>}
        <span className="avatars">{who.length ? who.map(p => <Avatar key={p.id} p={p} small />) : <em>Ninguém marcado</em>}{!!who.length && !!out.length && <em className="out">sem {out.map(p => p.name).join(', ')}</em>}{!!free.length && <em className="out">{free.map(p => p.name).join(', ')} não {free.length > 1 ? 'pagam' : 'paga'}</em>}</span>
      </button>
      <button className={`lock-btn ${!split.locks[i.id] ? 'lk-open' : shut ? 'lk-shut' : 'lk-mine'}`} aria-pressed={!!split.locks[i.id]} title={!split.locks[i.id] ? 'Destravado' : shut ? `Travado por ${locker(i.id)}` : 'Travado por você'} aria-label={split.locks[i.id] ? `${i.name} travado por ${locker(i.id)}` : `Travar ${i.name}`} onClick={() => toggleLock(i)}>{split.locks[i.id] ? <Lock /> : <LockOpen />}</button>
      <button className={`join${shut ? ' locked' : ''}`} aria-pressed={inIt} aria-disabled={shut} aria-label={`Eu participo de ${i.name}`} onClick={() => toggle(i)}>{inIt ? <Check /> : <Plus />}<span>Eu</span></button>
    </li>
  }
  if (!all.length && !groups.length) return <div className="empty"><h2>Nenhum gasto ainda</h2><p>Leia o QR code de uma nota ou adicione o primeiro item.</p></div>
  return <>
    <div className="filters"><label className="search"><Search /><input type="search" aria-label="Buscar item" placeholder="Buscar" value={q} onChange={e => setQ(e.target.value)} /></label>
      <Chips label="Filtro" value={f} onChange={setF} options={[['all', 'Todos'], ['mine', 'Meus'], ['pending', `Pendentes${pend.size ? ` (${pend.size})` : ''}`]]} /></div>
    {!!pend.size && f !== 'pending' && <button className="notice warn" onClick={() => setF('pending')}>{pend.size === 1 ? '1 item está fora da conta' : `${pend.size} itens estão fora da conta`} porque falta marcar quem participa ou quem pagou.</button>}
    {f === 'all' && !q && <button className="link" onClick={() => open({ k: 'group' })}><Layers />Juntar itens em um grupo</button>}
    {!list.length && searching && <p className="empty">Nada por aqui.</p>}
    {groups.map(({ g, items }) => {
      const inIt = !!me && me in g.members, mine = me ? items.reduce((a, i) => a + (r.shares[i.id]?.[me] ?? 0), 0) : 0
      return <section className="card list group" key={g.id}><details open={searching || undefined}>
        <summary><Layers /><span className="grow"><span className="l1"><b>{g.name}</b><span>{brl(items.reduce((a, i) => a + i.cents, 0))}</span></span>
          <span className="l2"><span>{items.length} {items.length === 1 ? 'item' : 'itens'}{items.some(i => pend.has(i.id)) && ' · tem pendentes'}</span>{mine > 0 && <span>você {brl(mine)}</span>}</span>
          <span className="avatars">{people.filter(p => p.id in g.members).map(p => <Avatar key={p.id} p={p} small />)}</span></span><ChevronDown className="chev" /></summary>
        <ul>{items.map(i => row(i, g))}</ul>
        <div className="bar"><button className="link" onClick={() => open({ k: 'group', id: g.id })}><Pencil />Editar grupo</button><button className="link" onClick={() => open({ k: 'item', group: g.id })}><Plus />Novo item no grupo</button></div>
      </details><button className="join" aria-pressed={inIt} aria-label={`Eu participo de ${g.name}`} onClick={() => toggleGroup(g)}>{inIt ? <Check /> : <Plus />}<span>Eu</span></button></section>
    })}
    {sorted.map(([rid, items]) => <section className="card list" key={rid}>
      {rid ? <header><h2>{split.receipts[rid].name}<small>{split.receipts[rid].date && fmtDate(split.receipts[rid].date!)} · {brl(items.reduce((a, i) => a + i.cents, 0))}{split.receipts[rid].note && ` · ${split.receipts[rid].note}`}</small></h2><button className="icon" aria-label={`Editar nota ${split.receipts[rid].name}`} onClick={() => open({ k: 'receipt', id: rid })}><Pencil /></button></header> : (sections.size > 1 || !!groups.length) && <header><h2>Itens avulsos</h2></header>}
      <ul>{items.map(i => row(i))}</ul></section>)}
  </>
}

function Balances({ split, r, people, patch, open }: Ctx & { open: (m: Modal) => void }) {
  const nm = (k: string) => split.people[k]?.name ?? '?'
  const pays = Object.values(split.payments).sort((a, b) => b.at - a.at)
  const max = Math.max(1, ...people.map(p => Math.abs(r.people[p.id].balance)))
  const text = () => [`*${split.name}*`, `Total: ${brl(r.total)}`, '', ...people.map(p => `${p.name}: parte de ${brl(r.people[p.id].owes)}, pagou ${brl(r.people[p.id].paid)}`), '',
    ...(r.transfers.length ? ['*Para acertar:*', ...r.transfers.map(t => `${nm(t.from)} → ${nm(t.to)}: ${brl(t.cents)}${split.people[t.to].pix ? ` (Pix: ${split.people[t.to].pix})` : ''}`)] : ['Tudo acertado!']), ...(isLocal ? [] : ['', location.href])].join('\n')
  return <>
    {!!r.pending.length && <p className="notice warn">{r.pending.length} {r.pending.length === 1 ? 'item pendente não entrou' : 'itens pendentes não entraram'} neste acerto.</p>}
    {!!r.uncovered && <p className="notice warn">Os limites deixaram {brl(r.uncovered)} sem ninguém para cobrir. Por enquanto fica com quem pagou a conta.</p>}
    <section className="card"><header><h2>Quem paga quem</h2><button className="link" onClick={() => copy(text(), 'Resumo copiado')}><Copy />Copiar resumo</button></header>
      {!r.transfers.length ? <p className="empty">{r.total ? 'Tudo acertado, ninguém deve nada.' : 'As transferências aparecem quando houver gastos.'}</p> :
        <ul className="transfers">{r.transfers.map(t => <li key={t.from + t.to}>
          <div className="flow"><Avatar p={split.people[t.from]} /><span><b>{nm(t.from)}</b> <ArrowRight aria-label="paga para" /> <b>{nm(t.to)}</b></span><strong>{brl(t.cents)}</strong></div>
          <div className="bar">{split.people[t.to].pix ? <button className="link" onClick={() => copy(split.people[t.to].pix!, 'Chave Pix copiada')}><Copy />Pix de {nm(t.to)}</button> : <span />}
            <button className="btn small" onClick={() => { const p: Payment = { id: newId(), from: t.from, to: t.to, cents: t.cents, at: Date.now() }; patch({ [`payments.${p.id}`]: p }) }}><Check />Marcar como pago</button></div></li>)}</ul>}
    </section>
    <section className="card"><h2>Saldos</h2><ul className="saldos">{people.map(p => { const b = r.people[p.id].balance; return <li key={p.id}><button onClick={() => open({ k: 'person', id: p.id })}>
      <Avatar p={p} small /><span className="grow">{p.name}<i className={`meter ${b < 0 ? 'neg' : 'pos'}`} style={{ width: `${(Math.abs(b) / max) * 100}%` }} /></span><span className="val"><b className={b < 0 ? 'neg' : b > 0 ? 'pos' : ''}>{brl(Math.abs(b))}</b><small>{b > 0 ? 'recebe' : b < 0 ? 'deve' : 'quite'}</small></span></button></li> })}</ul></section>
    <section className="card"><header><h2>Pagamentos feitos</h2>{people.length > 1 && <button className="link" onClick={() => open({ k: 'pay' })}><Plus />Registrar</button>}</header>
      {!pays.length ? <p className="empty">Nenhum ainda.</p> : <ul className="plain">{pays.map(p => <li key={p.id}><span className="grow">{nm(p.from)} pagou {nm(p.to)}<small>{new Date(p.at).toLocaleDateString('pt-BR')}</small></span><b>{brl(p.cents)}</b><button className="icon" aria-label="Desfazer pagamento" onClick={() => confirm('Desfazer este pagamento?') && patch({ [`payments.${p.id}`]: DEL })}><Trash2 /></button></li>)}</ul>}</section>
  </>
}

/** Barras de uma cor só: comparam tamanhos, e o valor vai escrito ao lado. */
function Bars({ title, rows }: { title: string; rows: { k: string; label: string; v: number; sub?: string }[] }) {
  const max = Math.max(1, ...rows.map(x => x.v)), tot = rows.reduce((a, x) => a + x.v, 0)
  return <section className="card"><h2>{title}</h2><ul className="bars">{rows.map(x => <li key={x.k} title={`${x.label}: ${brl(x.v)} (${tot ? Math.round((x.v / tot) * 100) : 0}%)`}>
    <span className="l1"><span>{x.label}</span><b>{brl(x.v)}</b></span><span className="track"><i style={{ width: `${(x.v / max) * 100}%` }} /></span><small>{tot ? Math.round((x.v / tot) * 100) : 0}% do total{x.sub && ` · ${x.sub}`}</small></li>)}</ul></section>
}

function Stats({ split, r, people }: Omit<Ctx, 'patch'>) {
  const items = Object.values(split.items).filter(i => r.shares[i.id])
  if (!items.length) return <div className="empty"><h2>Sem números ainda</h2><p>Eles aparecem quando houver itens com participantes.</p></div>
  const group = (key: (i: Item) => string) => { const m: Record<string, number> = {}; items.forEach(i => { const k = key(i); m[k] = (m[k] ?? 0) + i.cents }); return Object.entries(m) }
  // na lista de maiores, um grupo conta como uma coisa só
  const top = Object.values(items.reduce<Record<string, { id: string; name: string; cents: number }>>((m, i) => {
    const g = i.groupId ? split.groups[i.groupId] : undefined, k = g?.id ?? i.id
    m[k] = { id: k, name: g?.name ?? i.name, cents: (m[k]?.cents ?? 0) + i.cents }
    return m
  }, {})).sort((a, b) => b.cents - a.cents), days = group(i => i.date).filter(([d]) => d).sort(([a], [b]) => a.localeCompare(b))
  const active = people.filter(p => r.people[p.id].consumed)
  return <>
    <dl className="tiles"><div><dt>Total</dt><dd>{brl(r.total)}</dd></div><div><dt>Média por pessoa</dt><dd>{brl(Math.round(r.total / Math.max(1, active.length)))}</dd></div><div><dt>Itens</dt><dd>{items.length}</dd></div><div><dt>Maior gasto</dt><dd>{brl(top[0].cents)}</dd></div></dl>
    <Bars title="Parte de cada um" rows={people.map(p => ({ k: p.id, label: p.name, v: r.people[p.id].owes, sub: `pagou ${brl(r.people[p.id].paid)}` })).sort((a, b) => b.v - a.v)} />
    <Bars title="Por tipo de gasto" rows={group(i => i.cat || 'Sem tipo').sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, label: k, v }))} />
    {days.length > 1 && <Bars title="Por dia" rows={days.map(([k, v]) => ({ k, label: fmtDate(k), v }))} />}
    <Bars title="Maiores gastos" rows={top.slice(0, 5).map(i => ({ k: i.id, label: i.name, v: i.cents }))} />
  </>
}

function People({ r, people, me, add, open }: { r: Result; people: Person[]; me?: string; add: (n: string) => string | undefined; open: (id: string) => void }) {
  return <section className="card"><h2>Pessoas</h2>
    <ul className="saldos">{people.map(p => <li key={p.id}><button onClick={() => open(p.id)}><Avatar p={p} /><span className="grow"><b>{p.name}</b>{p.id === me && ' (você)'}<small>{p.cap != null ? `Paga no máximo ${brl(p.cap)}` : 'Sem limite'}</small></span><span className="val"><b>{brl(r.people[p.id].owes)}</b><small>sua parte</small></span><Pencil className="hint-icon" /></button></li>)}</ul>
    <AddPerson onAdd={add} /></section>
}

function AddPerson({ onAdd, label = 'Adicionar' }: { onAdd: (n: string) => unknown; label?: string }) {
  const [n, setN] = useState('')
  return <form className="add" onSubmit={e => { e.preventDefault(); if (n.trim()) { onAdd(n.trim()); setN('') } }}><input aria-label="Nome da pessoa" placeholder="Nome" maxLength={40} value={n} onChange={e => setN(e.target.value)} /><button className="btn" disabled={!n.trim()}><UserPlus />{label}</button></form>
}

function Who({ people, me, onPick, onAdd, onClose }: { people: Person[]; me?: string; onPick: (id: string) => void; onAdd: (n: string) => void; onClose: () => void }) {
  return <Sheet title="Quem é você?" onClose={onClose}>
    <p className="hint">Escolha seu nome para ver sua parte e marcar o que consumiu. Fica salvo só neste aparelho.</p>
    <ul className="pick">{people.map(p => <li key={p.id}><button aria-pressed={p.id === me} onClick={() => onPick(p.id)}><Avatar p={p} />{p.name}</button></li>)}</ul>
    <h3>Não está na lista?</h3><AddPerson onAdd={onAdd} label="Entrar" />
  </Sheet>
}

function Share({ name, onClose }: { name: string; onClose: () => void }) {
  const url = location.href, msg = `Entra na divisão “${name}” e marca o que é seu:`
  return <Sheet title="Convidar" onClose={onClose}>
    {isLocal && <p className="notice warn">Em modo local este link só abre neste navegador.</p>}
    <div className="qr" role="img" aria-label="QR code do link" dangerouslySetInnerHTML={{ __html: renderSVG(url, { border: 2 }) }} />
    <p className="hint center">Quem tiver o link pode ver e editar tudo nesta divisão.</p>
    <input readOnly aria-label="Link da divisão" value={url} onFocus={e => e.target.select()} />
    <div className="stack"><button className="btn primary" onClick={() => copy(url, 'Link copiado')}><Copy />Copiar link</button>
      <a className="btn" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${msg}\n${url}`)}`}>Mandar no WhatsApp</a>
      {'share' in navigator && <button className="btn" onClick={() => navigator.share({ title: name, text: msg, url }).catch(() => {})}><Share2 />Outros apps</button>}</div>
  </Sheet>
}

function PersonSheet({ split, r, p, patch, onClose }: Omit<Ctx, 'people'> & { p: Person; onClose: () => void }) {
  const [name, setName] = useState(p.name), [cap, setCap] = useState(p.cap != null ? plain(p.cap) : ''), [pix, setPix] = useState(p.pix ?? '')
  const x = r.people[p.id]
  const used = Object.values(split.items).some(i => p.id in i.shares || p.id in i.payers) || Object.values(split.payments).some(y => y.from === p.id || y.to === p.id)
  const bad = !name.trim() || (!!cap.trim() && toCents(cap) === null)
  return <Sheet title={p.name} onClose={onClose} foot={<>
    <button className="btn danger" onClick={() => { if (used) return toast('Tire a pessoa dos itens e pagamentos antes de remover'); if (confirm(`Remover ${p.name}?`)) { patch({ [`people.${p.id}`]: DEL, ...Object.fromEntries(Object.values(split.groups).filter(g => p.id in g.members).map(g => [`groups.${g.id}.members.${p.id}`, DEL])) }); onClose() } }}>Remover</button><span className="foot-msg" />
    <button className="btn primary" disabled={bad} onClick={() => { patch({ [`people.${p.id}.name`]: name.trim(), [`people.${p.id}.cap`]: toCents(cap), [`people.${p.id}.pix`]: pix.trim() || DEL }); onClose() }}>Salvar</button></>}>
    <div className="row2"><label className="field grow">Nome<input value={name} maxLength={40} onChange={e => setName(e.target.value)} /></label>
      <div className="field price"><span>Paga no máximo</span><Money label="Paga no máximo" placeholder="sem limite" value={cap} onChange={setCap} /></div></div>
    <p className="hint">Limite do total nesta divisão. O que passar é dividido entre quem participou dos mesmos itens.</p>
    <label className="field">Chave Pix<input value={pix} maxLength={140} placeholder="Opcional. Visível para quem tem o link" onChange={e => setPix(e.target.value)} /></label>
    <h3>Extrato</h3>
    <ul className="plain">{Object.values(split.items).filter(i => r.shares[i.id] && p.id in i.shares).map(i => <li key={i.id}><span className="grow">{i.name}<small>de {brl(i.cents)}</small></span><b>{brl(r.shares[i.id][p.id] ?? 0)}</b></li>)}
      {!!r.shares[EXTRA]?.[p.id] && <li><span className="grow">Excedente do limite de outra pessoa</span><b>{brl(r.shares[EXTRA][p.id])}</b></li>}
      {x.consumed > x.owes && <li><span className="grow">Coberto pelos outros<small>consumiu {brl(x.consumed)}</small></span><b>{brl(x.consumed - x.owes)}</b></li>}</ul>
    <dl className="sum"><div><dt>Parte na conta</dt><dd>{brl(x.owes)}</dd></div>{!!x.absorbed && <div><dt>Ficou sem cobertura</dt><dd>{brl(x.absorbed)}</dd></div>}<div><dt>Pagou de itens</dt><dd>{brl(x.paid)}</dd></div>{!!x.sent && <div><dt>Transferiu</dt><dd>{brl(x.sent)}</dd></div>}{!!x.received && <div><dt>Recebeu</dt><dd>{brl(x.received)}</dd></div>}
      <div><dt><b>{x.balance < 0 ? 'Deve' : 'Tem a receber'}</b></dt><dd><b>{brl(Math.abs(x.balance))}</b></dd></div></dl>
  </Sheet>
}

function ReceiptSheet({ split, people, cats, rec, me, patch, onClose }: Omit<Ctx, 'r'> & { me?: string; cats: string[]; rec: Receipt; onClose: () => void }) {
  const items = Object.values(split.items).filter(i => i.receiptId === rec.id)
  const [name, setName] = useState(rec.name), [note, setNote] = useState(rec.note ?? '')
  // null = não mexer nos itens
  const [payer, setPayer] = useState<string | null>(null), [who, setWho] = useState<string[] | null>(null), [cat, setCat] = useState<string | null>(null)
  const url = govUrl(rec.url)
  const toLock = items.filter(i => !split.locks[i.id] && canLock(split, i, me)), toUnlock = items.filter(i => split.locks[i.id] && canUnlock(split, i.id, me))
  const save = () => {
    const p: Patch = { [`receipts.${rec.id}.name`]: name.trim(), [`receipts.${rec.id}.note`]: note.trim() || DEL }
    for (const i of items) {
      if (payer) p[`items.${i.id}.payers`] = { [payer]: i.cents }
      if (who) { p[`items.${i.id}.shares`] = Object.fromEntries(who.map(k => [k, 1])); p[`items.${i.id}.mode`] = 'equal' }
      if (cat !== null) p[`items.${i.id}.cat`] = cat.trim() || DEL
    }
    patch(p); onClose()
  }
  return <Sheet title="Nota" onClose={onClose} foot={<><button className="btn danger" onClick={() => { if (confirm(`Excluir a nota e os ${items.length} itens dela?`)) { patch({ [`receipts.${rec.id}`]: DEL, ...Object.fromEntries(items.map(i => [`items.${i.id}`, DEL])) }); onClose() } }}>Excluir nota</button><span className="foot-msg" /><button className="btn primary" disabled={!name.trim()} onClick={save}>Salvar</button></>}>
    <label className="field">Nome<input value={name} maxLength={80} onChange={e => setName(e.target.value)} /></label>
    <label className="field">Observação<input value={note} maxLength={300} placeholder="Opcional" onChange={e => setNote(e.target.value)} /></label>
    {url && <a className="link" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink />Ver nota original</a>}
    {(!!toLock.length || !!toUnlock.length) && <div className="bar">
      {!!toLock.length && <button className="btn small" onClick={() => patch(Object.fromEntries(toLock.map(i => [`locks.${i.id}`, me])))}><Lock />Travar {toLock.length} {toLock.length === 1 ? 'item' : 'itens'}</button>}
      {!!toUnlock.length && <button className="btn small" onClick={() => patch(Object.fromEntries(toUnlock.map(i => [`locks.${i.id}`, DEL])))}><LockOpen />Destravar {toUnlock.length} {toUnlock.length === 1 ? 'item' : 'itens'}</button>}</div>}
    <h3>Mudar todos os {items.length} itens</h3><p className="hint">Só o que você mexer aqui é alterado.</p>
    <fieldset><legend>Quem pagou</legend><div className="chips">{people.map(p => <button key={p.id} aria-pressed={payer === p.id} onClick={() => setPayer(payer === p.id ? null : p.id)}><Avatar p={p} small />{p.name}</button>)}</div></fieldset>
    <fieldset><legend>Quem participa</legend><div className="chips">{people.map(p => <button key={p.id} aria-pressed={!!who?.includes(p.id)} onClick={() => { const n = who?.includes(p.id) ? who.filter(k => k !== p.id) : [...(who ?? []), p.id]; setWho(n.length ? n : null) }}><Avatar p={p} small />{p.name}</button>)}</div></fieldset>
    <fieldset><legend>Tipo de gasto</legend><CatPicker value={cat ?? ''} onChange={setCat} used={cats} /></fieldset>
  </Sheet>
}

function PaySheet({ people, me, onSave, onClose }: { people: Person[]; me?: string; onSave: (p: Payment) => void; onClose: () => void }) {
  const [from, setFrom] = useState(me ?? people[0].id), [to, setTo] = useState(people.find(p => p.id !== (me ?? people[0].id))!.id), [v, setV] = useState('')
  const cents = toCents(v), sel = (val: string, set: (s: string) => void, l: string) => <label className="field grow">{l}<select value={val} onChange={e => set(e.target.value)}>{people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  return <Sheet title="Registrar pagamento" onClose={onClose} foot={<><span className="foot-msg">{from === to ? 'Escolha pessoas diferentes' : ''}</span><button className="btn primary" disabled={!cents || from === to} onClick={() => onSave({ id: newId(), from, to, cents: cents!, at: Date.now() })}>Salvar</button></>}>
    <div className="row2">{sel(from, setFrom, 'De')}{sel(to, setTo, 'Para')}</div><div className="field"><span>Valor</span><Money label="Valor" value={v} onChange={setV} /></div>
  </Sheet>
}

function SettingsSheet({ split, patch, onClose, onDelete }: { split: Split; patch: (p: Patch) => void; onClose: () => void; onDelete: () => void }) {
  const [name, setName] = useState(split.name), [note, setNote] = useState(split.note ?? '')
  return <Sheet title="Configurações" onClose={onClose} foot={<><button className="btn danger" onClick={() => confirm(`Apagar “${split.name}” para todo mundo? Não dá para desfazer.`) && onDelete()}>Apagar divisão</button><span className="foot-msg" /><button className="btn primary" disabled={!name.trim()} onClick={() => { patch({ name: name.trim(), note: note.trim() || DEL }); onClose() }}>Salvar</button></>}>
    <label className="field">Nome<input value={name} maxLength={80} onChange={e => setName(e.target.value)} /></label>
    <label className="field">Anotações<textarea rows={4} value={note} maxLength={2000} placeholder="Combinados, endereço, o que quiser" onChange={e => setNote(e.target.value)} /></label>
  </Sheet>
}
