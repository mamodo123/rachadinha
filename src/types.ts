/** Todos os valores monetários são inteiros em centavos. */
export interface Person { id: string; name: string; color: number; at: number; cap?: number | null; pix?: string }

/**
 * equal: shares = 1 para quem participa
 * parts: shares = nº de partes/unidades
 * percent: shares = porcentagem
 * exact: shares = centavos fixos, ou REST para dividir igualmente o que sobrar
 *
 * Em parts, percent e exact, 0 = consome mas não paga: continua participante, com parte zero.
 */
export type Mode = 'equal' | 'parts' | 'percent' | 'exact'
export const REST = -1

export interface Item {
  id: string; name: string; cents: number; date: string; at: number
  /** quantidade com unidade, ex.: "3 un" */ qty?: string
  /** centavos de cada um, só quando o valor foi digitado por unidade; cents é sempre o total */ unit?: number
  cat?: string; note?: string; receiptId?: string; groupId?: string
  /** quem adicionou */ by?: string
  payers: Record<string, number>
  mode: Mode
  shares: Record<string, number>
}
export interface Receipt { id: string; name: string; at: number; date?: string; key?: string; url?: string; note?: string }
/** Junta itens (pão, tomate, carne = "Hambúrguer"). Quem vale na conta é o shares de cada item; members é o padrão do grupo. */
export interface Group { id: string; name: string; at: number; members: Record<string, number> }
export interface Payment { id: string; from: string; to: string; cents: number; at: number }
export interface Split {
  name: string; createdAt: number; note?: string
  people: Record<string, Person>
  items: Record<string, Item>
  receipts: Record<string, Receipt>
  groups: Record<string, Group>
  payments: Record<string, Payment>
  /** item travado -> quem travou. Fica fora do item para o firestore.rules conseguir conferir. */
  locks: Record<string, string>
}
