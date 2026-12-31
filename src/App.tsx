import { useEffect, useState } from 'react'
import { ArrowRight, Plus, X } from 'lucide-react'
import { forgetMine, getMine, isLocal, saveMine, store } from './store'
import { SplitPage } from './SplitPage'
import type { Person } from './types'
import { newId } from './util'
import { toast, Toaster } from './ui'

const route = () => location.hash.match(/^#\/d\/([a-z0-9]{20})$/)?.[1]

export function App() {
  const [id, setId] = useState(route)
  useEffect(() => { const f = () => { setId(route()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return <>{id ? <SplitPage key={id} id={id} /> : <Home />}<Toaster /></>
}

function Home() {
  const [mine, setMine] = useState(getMine)
  const [name, setName] = useState(''), [me, setMe] = useState(() => localStorage.getItem('racha:name') ?? ''), [others, setOthers] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { document.title = 'Rachadinha' }, [])

  const create = async (e: React.FormEvent) => {
    e.preventDefault()
    const names = [me, ...others.split(/[,\n;]/)].map(s => s.trim().slice(0, 40)).filter((s, i, a) => s && a.findIndex(x => x.toLowerCase() === s.toLowerCase()) === i)
    const at = Date.now(), id = newId(20)
    const people = Object.fromEntries(names.map((n, i) => { const p: Person = { id: newId(), name: n, color: i, at: at + i }; return [p.id, p] }))
    setBusy(true)
    // sem rede o Firestore guarda e envia depois; não espera a confirmação para entrar
    const p = store.create(id, { name: name.trim(), createdAt: at, people, items: {}, receipts: {}, groups: {}, payments: {}, locks: {} }, { by: Object.keys(people)[0], name: names[0], lines: [`criou a divisão com ${names.join(', ')}`.slice(0, 200)] })
    const failed = await Promise.race([p.then(() => false, () => true), new Promise<boolean>(r => setTimeout(() => r(false), 2500))])
    if (failed) { setBusy(false); return toast('Não consegui criar a divisão. Tente de novo em instantes.') }
    p.catch(() => toast('Não consegui salvar a divisão na nuvem'))
    localStorage.setItem('racha:name', me.trim())
    saveMine({ id, name: name.trim(), me: Object.keys(people)[0] })
    location.hash = `/d/${id}`
  }

  return <main className="home">
    <header><h1>Rachadinha</h1><p>Divida qualquer conta, do jeito que foi. Cada um abre o link e marca o seu.</p></header>
    <form className="card receipt" onSubmit={create}>
      <h2>Nova divisão</h2>
      <label className="field">Nome<input required maxLength={80} placeholder="Ex.: Churras de domingo" value={name} onChange={e => setName(e.target.value)} /></label>
      <label className="field">Você<input required maxLength={40} placeholder="Seu nome" autoComplete="given-name" value={me} onChange={e => setMe(e.target.value)} /></label>
      <label className="field">Mais quem?<input placeholder="Ana, Bruno, Carla" value={others} onChange={e => setOthers(e.target.value)} /></label>
      <p className="hint">Separe por vírgula. Dá para adicionar gente depois.</p>
      <button className="btn primary wide" disabled={busy || !name.trim() || !me.trim()}><Plus />Criar divisão</button>
    </form>
    <section><h2>Suas divisões</h2>
      {!mine.length && <p className="empty">As divisões que você criar ou abrir por link aparecem aqui.</p>}
      <ul className="mine">{mine.map(m => <li key={m.id}><a href={`#/d/${m.id}`}><b>{m.name || 'Divisão'}</b><small>vista em {new Date(m.seen).toLocaleDateString('pt-BR')}</small><ArrowRight /></a>
        <button className="icon" aria-label={`Tirar ${m.name} da lista`} onClick={() => { if (confirm(`Tirar “${m.name}” desta lista? ${isLocal ? 'Sem o link você não a encontra mais.' : 'A divisão continua existindo no link.'}`)) { forgetMine(m.id); setMine(getMine()) } }}><X /></button></li>)}</ul>
    </section>
    {isLocal && <p className="notice warn">Modo local: as divisões ficam só neste navegador e o link não funciona em outros aparelhos.</p>}
  </main>
}
