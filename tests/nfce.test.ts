import { describe, expect, it } from 'vitest'
import { applyDiscount, govUrl, parseQr, parseReceipt } from '../src/nfce'
import { parseQty, toCents } from '../src/util'

// chaves fictícias com dígito verificador calculado
const key = (() => {
  const b = '4326010000000000000065001000000123100000001'
  let w = 2, s = 0
  for (let i = 42; i >= 0; i--) { s += +b[i] * w; w = w === 9 ? 2 : w + 1 }
  const d = 11 - (s % 11)
  return b + (d > 9 ? 0 : d)
})()

describe('QR', () => {
  it('v2 online', () => {
    const q = parseQr(`https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx?p=${key}|2|1|1|ABCDEF`)
    expect(q).toMatchObject({ key, uf: 'RS', month: '01/2026', number: '123' })
    expect(q.url).toContain('sefaz.rs.gov.br')
    expect(q.total).toBeUndefined()
  })
  it('contingência e v1 trazem o total', () => {
    expect(parseQr(`https://x.gov.br/q?p=${key}%7C2%7C1%7C15%7C45.90%7Cabc%7C1%7CFF`).total).toBe(4590)
    expect(parseQr(`https://x.gov.br/q?chNFe=${key}&nVersao=100&tpAmb=1&vNF=12.34&cHash=1`).total).toBe(1234)
  })
  it('QR qualquer é devolvido cru e sem link', () => {
    expect(parseQr('00020126PIX')).toEqual({ raw: '00020126PIX', url: undefined })
    for (const u of ['https://evil.com/?x=.gov.br', 'https://sefaz.gov.br.evil.com', 'javascript:alert(1)', 'https://a@x.gov.br']) expect(govUrl(u)).toBeUndefined()
  })
})

const html = `<html><body><div class="txtCenter"><div id="u20" class="txtTopo">MERCADO TESTE LTDA</div><div class="text">
 CNPJ: 00.000.000/0001-00</div></div><table id="tabResult"><tr id="Item + 1"><td valign="top"><span class="txtTit">CERVEJA
 LATA 350ML</span><span class="RCod"> (Código: 789 )</span><br><span class="Rqtd"><strong>Qtde.:</strong>6</span><span class="RUN"><strong>UN: </strong>UN</span><span class="RvlUnit"><strong>Vl. Unit.:</strong>&nbsp;4,5</span></td><td class="txtTit noWrap" align="right">Vl. Total<br><span class="valor">27,00</span></td></tr>
 <tr id="Item + 2"><td><span class="txtTit">PICANHA KG</span><span class="RCod">(Código: 12 )</span><br><span class="Rqtd"><strong>Qtde.:</strong>1,234</span><span class="RUN"><strong>UN: </strong>KG</span><span class="RvlUnit"><strong>Vl. Unit.:</strong>&nbsp;89,90</span></td><td>Vl. Total<br><span class="valor">1.110,94</span></td></tr></table>
 <div id="totalNota"><label>Valor total R$:</label><span>1.137,94</span><label>Descontos R$:</label><span>10,00</span><label>Valor a pagar R$:</label><span>1.127,94</span></div><li><strong>Emissão: </strong>15/01/2026 20:31:00</li></body></html>`

describe('nota', () => {
  const lines = [{ name: 'CERVEJA LATA 350ML', qty: '6 un', cents: 2700 }, { name: 'PICANHA KG', qty: '1,234 kg', cents: 111094 }]
  it('HTML do portal', () => {
    expect(parseReceipt(html)).toMatchObject({ lines, discount: 1000, total: 112794, date: '2026-01-15', store: 'MERCADO TESTE LTDA' })
  })
  it('texto copiado', () => {
    const t = 'MERCADO TESTE LTDA\nCNPJ: 00.000.000/0001-00\nCERVEJA LATA 350ML (Código: 789 )\nQtde.:6 UN: UN Vl. Unit.: 4,5\tVl. Total\n27,00\nPICANHA KG (Código: 12 )\nQtde.:1,234 UN: KG Vl. Unit.: 89,90\tVl. Total\n1.110,94\nQtd. total de itens:\n2'
    expect(parseReceipt(t)).toMatchObject({ lines, discount: 0, store: 'MERCADO TESTE LTDA' })
  })
  it('formato de MG', () => {
    const t = '<table><tr><td><h7>AGUA</h7>(Código: 1)</td><td>Qtde total de ítens: 2.0000</td><td>UN: UN</td><td>Valor total R$: R$ 5,98</td></tr></table>'
    expect(parseReceipt(t).lines).toEqual([{ name: 'AGUA', qty: '2 un', cents: 598 }])
  })
  it('XML', () => {
    const x = `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe${key}"><ide><dhEmi>2026-01-15T20:00:00-03:00</dhEmi></ide><emit><xNome>LOJA</xNome></emit><det nItem="1"><prod><xProd>PAO</xProd><uCom>KG</uCom><qCom>0.5000</qCom><vProd>7.50</vProd><vDesc>0.50</vDesc></prod></det><total><ICMSTot><vNF>7.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`
    expect(parseReceipt(x)).toEqual({ lines: [{ name: 'PAO', qty: '0,5 kg', cents: 750 }], store: 'LOJA', date: '2026-01-15', key, discount: 50, total: 700 })
  })
  it('lista solta', () => {
    expect(parseReceipt('Pizza calabresa R$ 59,90\n2 Cocas - 18,00\nTotal 77,90').lines).toEqual([{ name: 'Pizza calabresa', cents: 5990 }, { name: '2 Cocas', cents: 1800 }])
  })
  it('desconto rateado', () => {
    expect(applyDiscount(lines, 1000).reduce((a, l) => a + l.cents, 0)).toBe(112794)
  })
})

it('toCents', () => {
  expect(['1.234,56', '12.5', 'R$ 50', '1.500', '0,07', 'abc', '', '1,2,3'].map(toCents)).toEqual([123456, 1250, 5000, 150000, 7, null, null, null])
})

it('parseQty', () => {
  expect(['3', '3 un', '1,234 kg', '0.5', '0.500', '1.000 un', '0', '', 'abc', '-2'].map(parseQty)).toEqual([3, 3, 1.234, 0.5, 0.5, 1000, 0, 0, 0, 0])
})
