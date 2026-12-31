import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import type { Person } from './types'
import { toCents } from './util'

/** Folha que sobe de baixo no celular e vira janela central no desktop. */
export function Sheet({ title, onClose, children, foot }: { title: string; onClose?: () => void; children: ReactNode; foot?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); if (document.activeElement?.getAttribute('aria-label') === 'Fechar') d.focus(); return () => d.close() }, [])
  return (
    <dialog ref={ref} tabIndex={-1} className="sheet" aria-label={title} onCancel={e => { e.preventDefault(); onClose?.() }}>
      <header><h2>{title}</h2>{onClose && <button type="button" className="icon" onClick={onClose} aria-label="Fechar"><X /></button>}</header>
      <div className="sheet-body">{children}</div>
      {foot && <footer>{foot}</footer>}
    </dialog>
  )
}

export function Avatar({ p, off, small }: { p?: Person; off?: boolean; small?: boolean }) {
  const ini = (p?.name ?? '?').trim().split(/\s+/).map(w => [...w][0]).slice(0, 2).join('').toUpperCase()
  return <span className={`avatar c${(p?.color ?? 0) % 10}${off ? ' off' : ''}${small ? ' small' : ''}`} title={p?.name} aria-hidden="true">{ini}</span>
}

/** Campo de dinheiro: guarda o texto digitado, devolve centavos (ou null). */
export function Money({ value, onChange, label, placeholder = '0,00', auto }: { value: string; onChange: (text: string, cents: number | null) => void; label: string; placeholder?: string; auto?: boolean }) {
  return <span className={`money${value && toCents(value) === null ? ' bad' : ''}`}><span>R$</span>
    <input inputMode="decimal" aria-label={label} autoFocus={auto} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value, toCents(e.target.value))} /></span>
}

export function Chips<T extends string>({ options, value, onChange, label }: { options: [T, ReactNode][]; value: T; onChange: (v: T) => void; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([k, t]) => <button type="button" key={k} aria-pressed={k === value} onClick={() => onChange(k)}>{t}</button>)}</div>
}

const CATS = ['Mercado', 'Restaurante', 'Bebidas', 'Transporte', 'Hospedagem', 'Lazer', 'Casa', 'Outros']
export function CatPicker({ value, onChange, used }: { value: string; onChange: (v: string) => void; used: string[] }) {
  const all = [...new Set([...CATS, ...used])]
  const [custom, setCustom] = useState(!!value && !all.includes(value))
  return <div className="chips">
    {all.map(c => <button type="button" key={c} aria-pressed={!custom && c === value} onClick={() => { setCustom(false); onChange(c === value ? '' : c) }}>{c}</button>)}
    {custom ? <input autoFocus maxLength={30} aria-label="Nova categoria" placeholder="Nova categoria" value={value} onChange={e => onChange(e.target.value)} />
      : <button type="button" onClick={() => { setCustom(true); onChange('') }}>+ Outra</button>}
  </div>
}

let show: (m: string) => void = () => {}
export const toast = (m: string) => show(m)
export function Toaster() {
  const [m, set] = useState(''), t = useRef(0)
  show = x => { set(x); clearTimeout(t.current); t.current = window.setTimeout(() => set(''), 3500) }
  // popover mantém o aviso acima dos <dialog> abertos
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const e = ref.current; if (!e?.showPopover) return; if (e.matches(':popover-open')) e.hidePopover(); if (m) e.showPopover() }, [m])
  return <div ref={ref} {...{ popover: 'manual' }} className="toast" role="status">{m}</div>
}

export async function copy(text: string, ok = 'Copiado') {
  try { await navigator.clipboard.writeText(text); toast(ok) } catch { prompt('Copie o texto:', text) }
}
