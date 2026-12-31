import { useState } from 'react'
import { DEL, type Patch } from './store'
import type { Group, Person, Split } from './types'
import { brl, newId } from './util'
import { Avatar, Sheet, toast } from './ui'

/** Um grupo tem participantes próprios, e cada item dentro dele aceita exceções (o vegetariano sai só da carne). */
export function GroupSheet({ group, split, people, patch, onClose }: { group?: Group; split: Split; people: Person[]; patch: (p: Patch) => void; onClose: () => void }) {
  const items = Object.values(split.items).sort((a, b) => a.at - b.at)
  const [name, setName] = useState(group?.name ?? '')
  const [members, setMembers] = useState<string[]>(() => people.filter(p => !group || p.id in group.members).map(p => p.id))
  const [picked, setPicked] = useState<string[]>(() => items.filter(i => group && i.groupId === group.id).map(i => i.id))
  const [who, setWho] = useState<Record<string, string[]>>(() => Object.fromEntries(items.map(i => [i.id, Object.keys(i.shares)])))
  const [q, setQ] = useState('')

  const flip = (l: string[], k: string) => (l.includes(k) ? l.filter(x => x !== k) : [...l, k])
  const toggleMember = (pid: string) => {
    const add = !members.includes(pid)
    setMembers(flip(members, pid))
    setWho({ ...who, ...Object.fromEntries(picked.map(i => [i, add ? [...new Set([...who[i], pid])] : who[i].filter(x => x !== pid)])) })
  }
  const toggleItem = (id: string) => {
    if (!picked.includes(id)) setWho({ ...who, [id]: members })
    setPicked(flip(picked, id))
  }
  const save = () => {
    const id = group?.id ?? newId(), p: Patch = {}
    if (!group) p[`groups.${id}`] = { id, name: name.trim(), at: Date.now(), members: Object.fromEntries(members.map(k => [k, 1])) }
    else {
      p[`groups.${id}.name`] = name.trim()
      for (const x of people) if (members.includes(x.id) !== x.id in group.members) p[`groups.${id}.members.${x.id}`] = members.includes(x.id) ? 1 : DEL
    }
    for (const i of items) {
      const on = picked.includes(i.id)
      if (!on) { if (group && i.groupId === id) p[`items.${i.id}.groupId`] = DEL; continue }
      if (i.groupId !== id) p[`items.${i.id}.groupId`] = id
      // só o que mudou é gravado, para não desfazer o que outra pessoa marcou agora
      if (i.mode === 'equal') for (const x of people) if (who[i.id].includes(x.id) !== x.id in i.shares) p[`items.${i.id}.shares.${x.id}`] = who[i.id].includes(x.id) ? 1 : DEL
    }
    patch(p); onClose()
  }
  const free = items.filter(i => !picked.includes(i.id) && (!i.groupId || !split.groups[i.groupId] || i.groupId === group?.id) && i.name.toLowerCase().includes(q.trim().toLowerCase()))

  return <Sheet title={group ? 'Editar grupo' : 'Novo grupo'} onClose={onClose} foot={<>
    {group && <button className="btn danger" onClick={() => {
      if (!confirm('Desfazer o grupo? Os itens continuam na divisão.')) return
      patch({ [`groups.${group.id}`]: DEL, ...Object.fromEntries(items.filter(i => i.groupId === group.id).map(i => [`items.${i.id}.groupId`, DEL])) }); toast('Grupo desfeito'); onClose()
    }}>Desfazer</button>}
    <span className="foot-msg">{brl(items.filter(i => picked.includes(i.id)).reduce((a, i) => a + i.cents, 0))}</span>
    <button className="btn primary" disabled={!name.trim()} onClick={save}>Salvar</button></>}>
    <label className="field">Nome<input value={name} maxLength={80} placeholder="Ex.: Hambúrguer" onChange={e => setName(e.target.value)} /></label>
    <fieldset><legend>Quem participa do grupo</legend><div className="chips">{people.map(p => <button key={p.id} aria-pressed={members.includes(p.id)} onClick={() => toggleMember(p.id)}><Avatar p={p} small />{p.name}</button>)}</div></fieldset>
    <fieldset><legend>Itens do grupo</legend>
      {picked.length ? <p className="hint">Toque em alguém para tirar só daquele item.</p> : <p className="hint">Escolha abaixo o que faz parte dele.</p>}
      <ul className="in-group">{items.filter(i => picked.includes(i.id)).map(i => <li key={i.id}>
        <label className="check"><input type="checkbox" checked onChange={() => toggleItem(i.id)} /><span className="grow">{i.name}</span><b>{brl(i.cents)}</b></label>
        {i.mode === 'equal' ? <div className="chips">{people.filter(p => members.includes(p.id) || who[i.id].includes(p.id)).map(p => <button key={p.id} className="tiny" aria-label={`${p.name} em ${i.name}`} aria-pressed={who[i.id].includes(p.id)} onClick={() => setWho({ ...who, [i.id]: flip(who[i.id], p.id) })}>{p.name}</button>)}</div>
          : <small>Este item tem divisão própria. Ajuste no próprio item.</small>}
      </li>)}</ul></fieldset>
    <fieldset><legend>Adicionar itens</legend>
      {items.length > 8 && <input type="search" aria-label="Buscar item" placeholder="Buscar" value={q} onChange={e => setQ(e.target.value)} />}
      {free.map(i => <label className="check" key={i.id}><input type="checkbox" checked={false} onChange={() => toggleItem(i.id)} /><span className="grow">{i.name}</span><span>{brl(i.cents)}</span></label>)}
      {!free.length && <p className="hint">Nenhum item disponível.{!items.length && ' Dá para salvar o grupo e adicionar itens depois.'}</p>}</fieldset>
  </Sheet>
}
