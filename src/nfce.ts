import { toCents } from './util'
import { allocate } from './calc'

const UF: Record<string, string> = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' }

export interface QrInfo { raw: string; url?: string; key?: string; uf?: string; month?: string; cnpj?: string; number?: string; total?: number }

/** Só portais do governo podem ser abertos ou consultados a partir de um QR. */
export function govUrl(raw?: string): string | undefined {
  try {
    const u = new URL((raw ?? '').trim())
    if (/^https?:$/.test(u.protocol) && !u.username && !u.port && u.hostname.endsWith('.gov.br')) return u.href
  } catch { /* não é URL */ }
}

function validKey(k: string) {
  let w = 2, s = 0
  for (let i = 42; i >= 0; i--) { s += Number(k[i]) * w; w = w === 9 ? 2 : w + 1 }
  const d = 11 - (s % 11)
  return (d > 9 ? 0 : d) === Number(k[43])
}

/** Entende o QR da NFC-e v1 (chNFe=…&vNF=…), v2 e v3 (p=chave|versão|…), online e contingência. */
export function parseQr(input: string): QrInfo {
  const raw = input.trim(), info: QrInfo = { raw, url: govUrl(raw) }
  let text = raw
  try { text = decodeURIComponent(raw) } catch { /* mantém o original */ }
  const key = [...text.replace(/(\d{4}) (?=\d{4})/g, '$1').matchAll(/(?<!\d)\d{44}(?!\d)/g)].map(m => m[0]).find(validKey)
  if (!key) return info
  Object.assign(info, { key, uf: UF[key.slice(0, 2)], month: `${key.slice(4, 6)}/20${key.slice(2, 4)}`, cnpj: key.slice(6, 20).replace(/(..)(...)(...)(....)(..)/, '$1.$2.$3/$4-$5'), number: String(Number(key.slice(25, 34))) })
  const v1 = text.match(/[?&]vNF=([\d.,]+)/i)
  const p = text.slice(text.indexOf(key)).split('|')
  const v = v1?.[1] ?? (p.length >= 7 ? p[4] : undefined)
  if (v) info.total = toCents(v) ?? undefined
  return info
}

export interface Line { name: string; qty?: string; cents: number }
export interface Parsed { store?: string; date?: string; key?: string; discount: number; total?: number; lines: Line[] }

const BLOCK = /^(BR|TR|TD|TH|DIV|P|LI|TABLE|H[1-6]|UL|SECTION|HEADER)$/
function domText(n: Node): string {
  if (n.nodeType === 3) return (n.nodeValue ?? '').replace(/\s+/g, ' ')
  if (/^(SCRIPT|STYLE|HEAD)$/.test(n.nodeName)) return ''
  const t = Array.from(n.childNodes, domText).join('')
  return BLOCK.test(n.nodeName) ? `\n${t}\n` : t
}

const isoDate = (s?: string) => s?.replace(/(\d\d)\/(\d\d)\/(\d{4})/, '$3-$2-$1')
const qtyText = (q: string, un?: string) => {
  const n = Number(q.includes(',') ? q.replace(/\./g, '').replace(',', '.') : q)
  return `${Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: 3 }) : q}${un ? ` ${un.toLowerCase()}` : ''}`
}

/** Aceita XML da NF-e, HTML do portal, texto copiado da página ou uma lista "item  12,50". */
export function parseReceipt(input: string): Parsed {
  if (/<(nfeProc|NFe|infNFe)[\s>]/.test(input)) return parseXml(input)
  const html = /<(html|body|table|div|tr)[\s>]/i.test(input)
  const text = (html ? domText(new DOMParser().parseFromString(input, 'text/html').body) : input).replace(/[\u00a0\r]/g, ' ').replace(/ +/g, ' ')
  const lines: Line[] = []
  const re = /([^\n\t]+?)\s*\(C[óo]d(?:igo|\.)?:?\s*[^)\n]*\)\s*Qtde[^:]*:\s*([\d.,]+)\s*UN(?:ID)?:\s*([^\s\d]\S*?)?\s*(?:V(?:l|alor)\.? ?Unit[^:]*:\s*(?:R\$)?\s*[\d.,]+)?\s*(?:Vl\.?|Valor) ?total(?: ?R\$)?:?\s*(?:R\$)?\s*([\d.,]+)/gi
  for (const m of text.matchAll(re)) {
    const cents = toCents(m[4])
    if (cents) lines.push({ name: m[1].trim(), qty: qtyText(m[2], m[3]), cents })
  }
  const money = (r: RegExp) => { const m = text.match(r); return m ? toCents(m[1]) ?? undefined : undefined }
  if (!lines.length) for (const l of text.split('\n')) {
    const m = l.trim().match(/^(.*?\p{L}.*?)[\s.:;-]+(?:R\$ ?)?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+[.,]\d{2})$/u)
    const cents = m && toCents(m[2])
    if (m && cents && !/^(sub ?total|total|valor|desconto|troco|dinheiro|cart[ãa]o|cr[ée]dito|d[ée]bito|pix|tribut)/i.test(m[1])) lines.push({ name: m[1].trim(), cents })
  }
  const store = text.match(/([^\n\t]+?)\s*CNPJ:/i)?.[1].trim()
  return {
    lines,
    store: store && /\p{L}{2}/u.test(store) ? store.slice(0, 80) : undefined,
    date: isoDate(text.match(/Emiss[ãa]o:?\s*(\d\d\/\d\d\/\d{4})/i)?.[1] ?? text.match(/\d\d\/\d\d\/20\d\d/)?.[0]),
    key: parseQr(text).key,
    discount: money(/Descontos?\s*(?:R\$)?\s*:?\s*(?:R\$)?\s*([\d.]*\d,\d{2})/i) ?? 0,
    total: money(/Valor a pagar\s*(?:R\$)?\s*:?\s*(?:R\$)?\s*([\d.,]+)/i),
  }
}

function parseXml(src: string): Parsed {
  const d = new DOMParser().parseFromString(src, 'text/xml')
  const get = (e: Element | Document, t: string) => e.getElementsByTagNameNS('*', t)[0]?.textContent?.trim()
  const c = (s?: string) => Math.round(Number(s ?? 0) * 100) || 0
  const all = [...d.getElementsByTagNameNS('*', 'det')]
  // frete, seguro e outras despesas do item entram no preço dele
  const lines = all.map(e => ({ name: get(e, 'xProd') ?? 'Item', qty: qtyText(get(e, 'qCom') ?? '1', get(e, 'uCom')), cents: c(get(e, 'vProd')) + c(get(e, 'vFrete')) + c(get(e, 'vSeg')) + c(get(e, 'vOutro')) })).filter(l => l.cents > 0)
  const emit = d.getElementsByTagNameNS('*', 'emit')[0]
  return {
    lines, store: emit && (get(emit, 'xFant') || get(emit, 'xNome')), date: get(d, 'dhEmi')?.slice(0, 10),
    key: d.getElementsByTagNameNS('*', 'infNFe')[0]?.getAttribute('Id')?.replace(/\D/g, ''),
    discount: all.reduce((a, e) => a + c(get(e, 'vDesc')), 0),
    total: c(get(d, 'vNF')) || undefined,
  }
}

/** Rateia o desconto da nota proporcionalmente ao preço de cada item. */
export function applyDiscount(lines: Line[], discount: number): Line[] {
  const total = lines.reduce((a, l) => a + l.cents, 0)
  if (discount <= 0 || discount >= total) return lines
  const cut = allocate(discount, Object.fromEntries(lines.map((l, i) => [`i${i}`, l.cents])))
  return lines.map((l, i) => ({ ...l, cents: l.cents - cut[`i${i}`] }))
}
