export const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const plain = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')

/** "1.234,56", "12,5", "R$ 12.50" -> centavos. null se não for um valor. */
export function toCents(input: string): number | null {
  let s = input.replace(/R\$|\s/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return null
  const c = Math.round(Number(s) * 100)
  return Number.isSafeInteger(c) && c <= 100_000_000_00 ? c : null
}

const ABC = 'abcdefghijkmnpqrstuvwxyz23456789'
/** O id da divisão é o segredo do link, por isso vem de crypto. Sempre começa com letra. */
export function newId(len = 10): string {
  const b = crypto.getRandomValues(new Uint8Array(len))
  return Array.from(b, (x, i) => (i ? ABC[x % 32] : ABC[x % 24])).join('')
}

export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const fmtDate = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/')
