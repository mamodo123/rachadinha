import { useEffect, useState } from 'react'
import { store, type LogEntry } from './store'
import type { Person, Split } from './types'
import { Avatar } from './ui'

const PAGE = 100
const day = (t: number) => {
  const d = new Date(t), n = new Date(), y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1)
  return d.toDateString() === n.toDateString() ? 'Hoje' : d.toDateString() === y.toDateString() ? 'Ontem' : d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' })
}

export function History({ id, split, people }: { id: string; split: Split; people: Person[] }) {
  const [log, setLog] = useState<LogEntry[]>(), [max, setMax] = useState(PAGE), [who, setWho] = useState(''), [err, setErr] = useState(false)
  useEffect(() => { setErr(false); return store.watchLog(id, max, setLog, () => setErr(true)) }, [id, max])
  if (err) return <p className="notice warn">Não consegui carregar o histórico. Confira a conexão e recarregue a página.</p>
  if (!log) return <p className="empty" role="status">Carregando histórico…</p>
  const list = log.filter(e => !who || e.by === who)
  const days = new Map<string, LogEntry[]>()
  for (const e of list) days.set(day(e.at), [...(days.get(day(e.at)) ?? []), e])
  return <>
    <div className="chips" role="group" aria-label="Filtrar por pessoa"><button aria-pressed={!who} onClick={() => setWho('')}>Todos</button>{people.map(p => <button key={p.id} aria-pressed={who === p.id} onClick={() => setWho(who === p.id ? '' : p.id)}><Avatar p={p} small />{p.name}</button>)}</div>
    {!list.length && <p className="empty">{who ? 'Nenhuma ação desta pessoa por aqui.' : 'Nada registrado ainda. As próximas mudanças aparecem aqui.'}</p>}
    {[...days].map(([d, l]) => <section className="card" key={d}><h2>{d}</h2><ul className="log">{l.map(e => <li key={e.id}>
      <Avatar p={(e.by && split.people[e.by]) || { id: '', name: e.name || '?', color: 8, at: 0 }} small />
      <div className="grow"><p><b>{(e.by && split.people[e.by]?.name) || e.name || 'Alguém sem se identificar'}</b> {e.lines[0]}</p>
        {e.lines.length > 1 && (e.lines.length < 4 ? <ul>{e.lines.slice(1).map((x, i) => <li key={i}>{x}</li>)}</ul> : <details><summary>Ver mais {e.lines.length - 1} detalhes</summary><ul>{e.lines.slice(1).map((x, i) => <li key={i}>{x}</li>)}</ul></details>)}</div>
      <time dateTime={new Date(e.at).toISOString()}>{new Date(e.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></li>)}</ul></section>)}
    {log.length >= max && <button className="btn" onClick={() => setMax(max + PAGE)}>Carregar mais antigas</button>}
    <p className="hint">Cada ação fica no nome que a pessoa escolheu ao abrir o link.</p>
  </>
}
