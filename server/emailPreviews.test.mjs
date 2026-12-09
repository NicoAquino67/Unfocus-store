import assert from 'node:assert/strict'
import test from 'node:test'
import nodemailer from 'nodemailer'
import { createEmailMessage, productEmailItem, renderEmailPreview } from './emailPreviews.mjs'

test('el código de recuperación conserva ceros iniciales y escapa datos', () => {
  const html = renderEmailPreview('reset', { name: '<Alex>', code: '001234' })
  assert.match(html, /001234/)
  assert.match(html, /&lt;Alex&gt;/)
  assert.match(html, /30 minutos/)
  assert.throws(() => renderEmailPreview('reset', { name: 'Alex', code: '12345' }), /seis dígitos/)
})

test('los pedidos solo muestran el seguimiento cuando corresponde y es seguro', () => {
  const order = { name: 'Alex', reference: 'UF-1', items: [{ name: '<prenda>', details: 'Talle M' }], status: 'shipped' }
  const withoutTracking = renderEmailPreview('order', order)
  assert.match(withoutTracking, /&lt;prenda&gt;/)
  assert.doesNotMatch(withoutTracking, /Seguir mi pedido/)
  assert.match(renderEmailPreview('order', { ...order, trackingUrl: 'https://example.test/track?id=1&x=2' }), /id=1&amp;x=2/)
  assert.throws(() => renderEmailPreview('order', { ...order, trackingUrl: 'javascript:alert(1)' }), /HTTPS/)
  const cancelled = renderEmailPreview('order', { ...order, status: 'cancelled', trackingUrl: 'https://example.test/' })
  assert.match(cancelled, /cancelado/)
  assert.doesNotMatch(cancelled, /Seguir mi pedido/)
})

test('los demás prototipos muestran sus mensajes y enlaces previstos', () => {
  const order = { name: 'Alex', reference: 'UF-1', items: [{ name: 'Remera', details: 'Talle M' }], total: '$ 25.000' }
  const created = renderEmailPreview('order', { ...order, status: 'created', paymentInstructions: 'Paga por transferencia' })
  assert.match(created, /pendiente de pago/)
  assert.match(created, /Paga por transferencia/)
  const paid = renderEmailPreview('order', { ...order, status: 'paid', giftCardDetails: 'Código de ejemplo' })
  assert.match(paid, /Confirmamos el pago/)
  assert.match(paid, /Código de ejemplo/)
  assert.throws(() => renderEmailPreview('order', { ...order, status: 'unknown' }), /Estado de pedido/)
  assert.match(renderEmailPreview('welcome', { name: 'Alex', accountUrl: 'https://example.test/account' }), /cuenta ya está lista/)
  assert.match(renderEmailPreview('cart', { items: [{ name: 'Remera <azul>', details: 'Talle M' }], recoveryUrl: 'https://example.test/cart' }), /Remera &lt;azul&gt;/)
  assert.match(renderEmailPreview('restock', { product: 'Remera', size: 'M', productUrl: 'https://example.test/product' }), /talle M/)
  assert.throws(() => renderEmailPreview('other', {}), /Tipo de correo/)
})

test('el carrito enlaza la imagen y el nombre de cada producto cuando están disponibles', () => {
  const data = {
    items: [
      { name: 'Remera <azul>', details: 'Cantidad: 1 · Talle M', imageUrl: 'https://example.test/shirt.jpg', productUrl: 'https://example.test/product?item=1&size=M' },
      { name: 'Remera roja', details: 'Cantidad: 2', productUrl: 'https://example.test/red' },
    ],
    recoveryUrl: 'https://example.test/cart',
  }
  const html = renderEmailPreview('cart', data)
  assert.match(html, /href="https:\/\/example\.test\/product\?item=1&amp;size=M"><img src="https:\/\/example\.test\/shirt\.jpg" alt="Remera &lt;azul&gt;"/)
  assert.match(html, /href="https:\/\/example\.test\/product\?item=1&amp;size=M"[^>]*>Remera &lt;azul&gt;<\/a>/)
  assert.match(html, /href="https:\/\/example\.test\/red"[^>]*>Remera roja<\/a>/)
  assert.match(html, /Cantidad: 1 · Talle M/)
  assert.throws(() => renderEmailPreview('cart', { ...data, items: [{ name: 'Prenda', imageUrl: 'javascript:alert(1)' }] }), /HTTPS/)
  assert.throws(() => renderEmailPreview('cart', { ...data, items: [{ name: 'Prenda', productUrl: 'javascript:alert(1)' }] }), /HTTPS/)
})

test('los pedidos muestran los productos y conservan sus datos en todos los estados', () => {
  const items = [
    { name: 'Remera <azul>', details: 'Cantidad: 1 · Talle M · $ 25.000', imageUrl: 'https://example.test/a.jpg', productUrl: 'https://example.test/?producto=azul' },
    { name: 'Producto eliminado', details: 'Cantidad: 2' },
  ]
  for (const status of ['created', 'paid', 'shipped', 'cancelled']) {
    const data = { status, bodyText: 'Hola Alex,\n\nEstado del pedido', items }
    if (status === 'created' || status === 'paid') {
      data.bodyBeforeItems = 'Hola Alex,\n\nEstado del pedido'
      data.bodyAfterItems = 'Descuento: -$ 1.000\nTotal: $ 24.000\n\nDatos de pago'
    }
    const html = renderEmailPreview('order', data)
    assert.match(html, /href="https:\/\/example\.test\/\?producto=azul"><img src="https:\/\/example\.test\/a\.jpg" alt="Remera &lt;azul&gt;"/)
    assert.match(html, /Cantidad: 1 · Talle M · \$ 25\.000/)
    assert.match(html, /<strong>Producto eliminado<\/strong>/)
    if (data.bodyAfterItems) {
      assert.match(html, /Descuento: -\$ 1\.000<br>Total: \$ 24\.000/)
      assert.match(html, /Datos de pago/)
      assert.ok(html.indexOf('Estado del pedido') < html.indexOf('Remera &lt;azul&gt;'))
      assert.ok(html.indexOf('Remera &lt;azul&gt;') < html.indexOf('Total:'))
    }
  }
})

test('la reposición muestra el producto y la imagen enlazados a su página', () => {
  const item = productEmailItem({
    name: 'Remera', details: 'Talle M', slug: 'remera', imagePath: '/uploads/abc.webp', productId: 1,
  }, 'https://example.test/')
  const html = renderEmailPreview('restock', { product: item.name, size: 'M', productUrl: item.productUrl, item })
  assert.match(html, /href="https:\/\/example\.test\/\?producto=remera"><img src="https:\/\/example\.test\/uploads\/abc\.webp"/)
  assert.match(html, /talle M/)
  assert.match(html, /Ver la prenda/)
  assert.deepEqual(productEmailItem({ name: 'Eliminado', details: 'Talle M', slug: null, imagePath: '' }, 'https://example.test'), { name: 'Eliminado', details: 'Talle M' })
})

test('el correo real conserva el texto completo del pedido y usa un logo público', () => {
  const bodyText = 'Hola <Alex>,\n\nDescuento: -$ 1.000\nEnvío: Sin cargo\nTotal: $ 24.000\n\nTitular: Tienda\nCBU/CVU: 123'
  const html = renderEmailPreview('order', { status: 'created', bodyText }, { logoUrl: 'https://example.test/email-logo.png' })
  assert.match(html, /src="https:\/\/example\.test\/email-logo\.png"/)
  assert.match(html, /Hola &lt;Alex&gt;/)
  assert.match(html, /Descuento: -\$ 1\.000<br>Envío: Sin cargo<br>Total: \$ 24\.000/)
  assert.match(html, /Titular: Tienda<br>CBU\/CVU: 123/)
  assert.doesNotMatch(html, /Titular: Tienda\nCBU/)
})

test('los correos reales admiten el origen local y el plazo configurado', () => {
  const html = renderEmailPreview('cart', {
    items: [{ name: 'Remera', details: 'Talle M', productUrl: 'http://localhost:5173/?producto=remera' }],
    recoveryUrl: 'http://localhost:5173/?recuperar=abc', recoveryDays: 12,
  }, { logoUrl: 'http://localhost:5173/email-logo.png' })
  assert.match(html, /vence en 12 días/)
  assert.match(html, /href="http:\/\/localhost:5173\/\?producto=remera"/)
  assert.throws(() => renderEmailPreview('welcome', { name: 'Alex', accountUrl: 'http://example.test/' }), /HTTPS/)
})

test('el mensaje enviado conserva texto y HTML sin modificar los correos sin plantilla', async () => {
  const message = {
    fromName: 'UnFocus', fromEmail: 'shop@example.test', to: 'client@example.test',
    subject: 'Restablece tu contraseña', text: 'Tu código es 001234',
    baseUrl: 'https://example.test', template: { kind: 'reset', data: { name: 'Alex', code: '001234' } },
  }
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true })
  const result = await transport.sendMail(createEmailMessage(message))
  const mime = result.message.toString()
  assert.match(mime, /Content-Type: multipart\/alternative/)
  assert.match(mime, /Content-Type: text\/plain/)
  assert.match(mime, /Content-Type: text\/html/)
  assert.match(mime, /001234/)
  const plainMessage = createEmailMessage({ ...message, template: undefined })
  assert.equal(plainMessage.text, message.text)
  assert.equal('html' in plainMessage, false)
})
