import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderEmailPreview } from '../server/emailPreviews.mjs'

const outputDirectory = process.argv[2]
if (!outputDirectory || !path.isAbsolute(outputDirectory)) {
  throw new Error('Indica un directorio de salida absoluto para las vistas previas.')
}
const projectDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const accountUrl = 'https://unfocus.shop/?cuenta=1'
const product = {
  name: 'Mind Unfiltered', details: 'Talle M · Cantidad: 1 · $ 25.000',
  imageUrl: 'https://unfocus.shop/uploads/b2469acc-f0c0-4255-957d-7df17173d2e8.webp',
  productUrl: 'https://unfocus.shop/?producto=mind-unfilteder',
}
const order = {
  name: 'Alex', reference: 'UF-EJEMPLO-123', accountUrl,
  items: [product],
  total: '$ 25.000', delivery: 'Envío a domicilio: Buenos Aires.',
}
const examples = [
  ['pedido-registrado', 'order', { ...order, status: 'created', paymentInstructions: 'Puedes retomar el pago desde tu cuenta.' }],
  ['pedido-pagado', 'order', { ...order, status: 'paid' }],
  ['pedido-enviado', 'order', { ...order, status: 'shipped', trackingCode: 'EJEMPLO123', trackingUrl: 'https://unfocus.shop/?cuenta=1' }],
  ['pedido-cancelado', 'order', { ...order, status: 'cancelled' }],
  ['recuperacion', 'reset', { name: 'Alex', code: '001234' }],
  ['bienvenida', 'welcome', { name: 'Alex', accountUrl }],
  ['carrito', 'cart', {
    items: [{ ...product, details: 'Cantidad: 1 · Talle M' }],
    recoveryUrl: 'https://unfocus.shop/?tienda=1',
  }],
  ['reposicion', 'restock', { product: product.name, size: 'M', productUrl: product.productUrl, item: { ...product, details: 'Talle M' } }],
]

await mkdir(outputDirectory, { recursive: true })
await copyFile(path.join(projectDirectory, 'src', 'assets', 'logo-full-color.png'), path.join(outputDirectory, 'logo.png'))
for (const [filename, kind, data] of examples) {
  await writeFile(path.join(outputDirectory, `${filename}.html`), renderEmailPreview(kind, data), 'utf8')
}
const links = examples.map(([filename]) => `<li><a href="${filename}.html">${filename}</a></li>`).join('\n')
await writeFile(path.join(outputDirectory, 'index.html'), `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Vistas previas UnFocus</title></head><body><h1>Vistas previas de correos UnFocus</h1><p>Datos ficticios; no se envió ningún correo.</p><ul>${links}</ul></body></html>`, 'utf8')
console.log(`Vistas previas generadas en ${outputDirectory}`)
