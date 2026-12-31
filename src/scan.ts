import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader'
import wasm from 'zxing-wasm/reader/zxing_reader.wasm?url'

prepareZXingModule({ overrides: { locateFile: (p: string, prefix: string) => (p.endsWith('.wasm') ? wasm : prefix + p) } })

export async function readQr(src: Blob | ImageData): Promise<string | undefined> {
  const r = await readBarcodes(src, { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 })
  return r.find(x => x.isValid && x.text)?.text
}
