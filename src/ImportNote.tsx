import { useEffect, useRef, useState } from 'react'
import { Camera, ClipboardPaste, Copy, ExternalLink, Image, Keyboard } from 'lucide-react'
import { applyDiscount, parseQr, parseReceipt, type Parsed, type QrInfo } from './nfce'
import type { Item, Person, Receipt } from './types'
import { brl, newId, plain, toCents, today } from './util'
import { Avatar, CatPicker, Chips, copy, Money, Sheet, toast } from './ui'

function Scanner({ onRead }: { onRead: (t: string) => void }) {
  const video = useRef<HTMLVideoElement>(null), done = useRef(onRead)
  done.current = onRead
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true, stream: MediaStream | undefined, timer = 0
    ;(async () => {
      try {
        if (!navigator.mediaDevices) throw new Error('sem câmera')
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } })
        if (!live) return s.getTracks().forEach(t => t.stop())
        stream = s
        const v = video.current!
        v.srcObject = s
        await v.play()
        const { readQr } = await import('./scan')
        const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
        const tick = async () => {
          if (!live) return
          if (v.videoWidth) {
            c.width = v.videoWidth; c.height = v.videoHeight
            g.drawImage(v, 0, 0)
            const t = await readQr(g.getImageData(0, 0, c.width, c.height)).catch(() => undefined)
            if (t && live) { navigator.vibrate?.(60); return done.current(t) }
          }
          timer = window.setTimeout(tick, 120)
        }
        tick()
      } catch (e) {
        if (live) setErr((e as Error).name === 'NotAllowedError' ? 'A câmera está bloqueada. Libere nas permissões do site ou use uma foto.' : 'Não consegui abrir a câmera. Use uma foto do QR ou cole a nota.')
      }
    })()
    return () => { live = false; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()) }
  }, [])
  return err ? <p className="notice">{err}</p> : <div className="scanner"><video ref={video} playsInline muted /><i /></div>
}

interface Row { id: string; on: boolean; name: string; price: string; qty?: string; cat?: string; full: number; net: number }

export function ImportNote({ people, me, cats, receipts, onImport, onClose }: {
  people: Person[]; me?: string; cats: string[]; receipts: Receipt[]
  onImport: (r: Receipt, items: Item[]) => void; onClose: () => void
}) {
  const [step, setStep] = useState<'scan' | 'paste' | 'review'>('scan')
  const [qr, setQr] = useState<QrInfo>()
  const [text, setText] = useState('')
  const [fail, setFail] = useState(false)
  const [parsed, setParsed] = useState<Parsed>()
  const [rows, setRows] = useState<Row[]>([])
  const [useDisc, setUseDisc] = useState(true)
  const [store, setStore] = useState(''), [date, setDate] = useState(today())
  const [payer, setPayer] = useState(me ?? people[0]?.id ?? '')
  const [who, setWho] = useState<'none' | 'all' | 'some'>('none')
  const [some, setSome] = useState<string[]>(me ? [me] : [])
  const [cat, setCat] = useState('')

  const gotQr = (t: string) => { setQr(parseQr(t)); setStep('paste') }
  const read = (src: string) => {
    setText(src)
    const p = parseReceipt(src)
    if (!p.lines.length) {
      const q = parseQr(src)
      if (q.key && src.length < 600) { setQr(q); setFail(false) } else setFail(true)
      return
    }
    const net = applyDiscount(p.lines, p.discount)
    setParsed(p)
    setRows(p.lines.map((l, i) => ({ id: newId(), on: true, name: l.name, qty: l.qty, full: l.cents, net: net[i].cents, price: plain(net[i].cents) })))
    setUseDisc(true); setFail(false)
    setStore(p.store ?? ''); setDate(p.date ?? today())
    setStep('review')
  }
  const paste = async () => {
    try { const t = await navigator.clipboard.readText(); if (t.trim()) read(t); else toast('Nada copiado ainda') } catch { toast('Toque no campo abaixo e cole ali') }
  }
  const photo = async (f?: File) => {
    if (!f) return
    const t = await import('./scan').then(m => m.readQr(f)).catch(() => undefined)
    if (t) gotQr(t); else toast('Não achei um QR nessa foto. Tente mais de perto.')
  }
  const set = (id: string, p: Partial<Row>) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...p } : r)))
  const sel = rows.filter(r => r.on), bad = sel.some(r => !toCents(r.price) || !r.name.trim())
  const sum = sel.reduce((a, r) => a + (toCents(r.price) ?? 0), 0)
  const key = parsed?.key ?? qr?.key
  const dup = key && receipts.find(r => r.key === key)

  const done = () => {
    const rid = newId(), at = Date.now()
    const ids = who === 'all' ? people.map(p => p.id) : who === 'some' ? some : []
    onImport({ id: rid, at, date, key, url: qr?.url, name: store.trim() || 'Nota' }, sel.map((r, i) => {
      const cents = toCents(r.price)!
      return { id: r.id, at: at + i, name: r.name.trim().slice(0, 120), cents, qty: r.qty, date, receiptId: rid, cat: r.cat ?? (cat.trim() || undefined), mode: 'equal', shares: Object.fromEntries(ids.map(k => [k, 1])), payers: payer ? { [payer]: cents } : {} }
    }))
  }

  if (step === 'review') return <Sheet title="O que entra na divisão?" onClose={onClose} foot={<>
    <span className="foot-msg"><b>{sel.length} de {rows.length}</b> · {brl(sum)}</span>
    <button type="button" className="btn primary" disabled={!sel.length || bad} onClick={done}>Importar</button></>}>
    {dup && <p className="notice warn">Esta nota já foi importada como “{dup.name}”. Importar de novo duplica os itens.</p>}
    <div className="row2">
      <label className="field grow">Nota<input value={store} maxLength={80} placeholder="Nome do lugar" onChange={e => setStore(e.target.value)} /></label>
      <label className="field">Data<input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
    </div>
    <div className="bar"><button type="button" className="link" onClick={() => setRows(rows.map(r => ({ ...r, on: sel.length < rows.length })))}>{sel.length < rows.length ? 'Marcar tudo' : 'Desmarcar tudo'}</button>
      {!!parsed?.discount && <label className="check"><input type="checkbox" checked={useDisc} onChange={e => { const d = e.target.checked; setUseDisc(d); setRows(rows.map(r => (r.price === plain(d ? r.full : r.net) ? { ...r, price: plain(d ? r.net : r.full) } : r))) }} />Ratear desconto de {brl(parsed.discount)}</label>}</div>
    <ul className="import">{rows.map(r => <li key={r.id} className={r.on ? '' : 'dim'}>
      <input type="checkbox" aria-label={`Incluir ${r.name}`} checked={r.on} onChange={e => set(r.id, { on: e.target.checked })} />
      <div className="grow"><span className="fit" data-text={r.name}><textarea className="bare" rows={1} aria-label="Nome do item" value={r.name} onChange={e => set(r.id, { name: e.target.value.replace(/\n/g, ' ') })} /></span>
        <small>{r.qty}{r.qty && ' · '}<select aria-label={`Tipo de ${r.name}`} value={r.cat ?? ''} onChange={e => set(r.id, { cat: e.target.value || undefined })}><option value="">{cat || 'sem tipo'}</option>{[...new Set(['Mercado', 'Restaurante', 'Bebidas', 'Transporte', 'Hospedagem', 'Lazer', 'Casa', 'Outros', ...cats])].map(c => <option key={c}>{c}</option>)}</select></small></div>
      <Money label={`Valor de ${r.name}`} value={r.price} onChange={t => set(r.id, { price: t })} />
    </li>)}</ul>
    <fieldset><legend>Quem pagou a nota</legend><div className="chips">{people.map(p => <button type="button" key={p.id} aria-pressed={payer === p.id} onClick={() => setPayer(p.id)}><Avatar p={p} small />{p.name}</button>)}</div></fieldset>
    <fieldset><legend>Quem participa</legend>
      <Chips label="Participantes" value={who} onChange={setWho} options={[['none', 'Cada um marca'], ['all', 'Todos'], ['some', 'Escolher']]} />
      {who === 'some' && <div className="chips">{people.map(p => <button type="button" key={p.id} aria-pressed={some.includes(p.id)} onClick={() => setSome(some.includes(p.id) ? some.filter(x => x !== p.id) : [...some, p.id])}><Avatar p={p} small />{p.name}</button>)}</div>}
      <p className="hint">{who === 'none' ? 'Os itens entram pendentes e cada pessoa marca o que consumiu pelo link.' : 'Dá para ajustar item por item depois.'}</p></fieldset>
    <fieldset><legend>Tipo de gasto <small>opcional, vale para a nota toda</small></legend><CatPicker value={cat} onChange={setCat} used={cats} /></fieldset>
  </Sheet>

  return <Sheet title="Importar nota" onClose={onClose}>
    {step === 'scan' ? <>
      <Scanner onRead={gotQr} />
      <p className="hint center">Aponte para o QR code da nota fiscal</p>
      <div className="stack">
        <label className="btn"><Image />Usar foto do QR<input type="file" accept="image/*" hidden onChange={e => { photo(e.target.files?.[0]); e.target.value = '' }} /></label>
        <button type="button" className="btn" onClick={() => setStep('paste')}><Keyboard />Colar texto da nota</button>
      </div></> : <>
      {qr && <div className="qr-info">
        {qr.key ? <p><b>Nota {qr.number}</b> · {qr.uf} · {qr.month}{qr.total ? ` · ${brl(qr.total)}` : ''}<br /><small>CNPJ {qr.cnpj}</small></p> : <p><b>Este QR não parece ser de nota fiscal.</b> Veja o que foi lido abaixo.</p>}
        <details open={!qr.key}><summary>Conteúdo lido do QR</summary><code>{qr.raw}</code><button type="button" className="link" onClick={() => copy(qr.raw)}><Copy />Copiar</button></details>
      </div>}
      {qr?.url ? <ol className="steps">
        <li><b>Abra a nota</b> e confirme que você é humano, se o site pedir.<a className="btn" href={qr.url} target="_blank" rel="noopener noreferrer"><ExternalLink />Abrir nota</a></li>
        <li><b>Copie a página toda:</b> segure em um texto, “Selecionar tudo” e “Copiar”. No computador, Ctrl+A e Ctrl+C.</li>
        <li><b>Volte aqui e cole.</b><button type="button" className="btn primary" onClick={paste}><ClipboardPaste />Colar nota</button></li>
      </ol> : <p className="hint">Cole o texto da página da nota, o XML, ou uma lista com um item por linha, como “Pizza 59,90”.</p>}
      <label className="field">Texto da nota<textarea rows={qr?.url ? 3 : 8} value={text} onChange={e => { setText(e.target.value); setFail(false) }} onPaste={e => { e.preventDefault(); read(e.clipboardData.getData('text')) }} /></label>
      {fail && <p className="notice warn">Não encontrei itens nesse texto. Confira se copiou a página inteira, com os produtos aparecendo. <button type="button" className="link" onClick={() => copy(text)}>Copiar o texto recebido</button></p>}
      <div className="bar"><button type="button" className="btn" onClick={() => { setStep('scan'); setQr(undefined); setFail(false) }}><Camera />Ler QR</button>
        <button type="button" className="btn primary" disabled={!text.trim()} onClick={() => read(text)}>Encontrar itens</button></div>
    </>}
  </Sheet>
}
