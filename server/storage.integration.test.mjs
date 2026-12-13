import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import mysql from 'mysql2/promise'
import { mysqlConfig } from './mysql.mjs'

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

async function availablePort() {
  const server = net.createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return port
}

test('checkout conserva el stock y lo restituye al cancelar', { timeout: 30000, skip: process.env.UNFOCUS_MYSQL_INTEGRATION !== '1' }, async (t) => {
  if (process.env.DB_HOST !== '127.0.0.1' || process.env.DB_NAME !== 'unfocus_integration_test') {
    throw new Error('La integración requiere una base local dedicada llamada unfocus_integration_test.')
  }
  const setup = await mysql.createConnection({ ...mysqlConfig(process.env), multipleStatements: true })
  try {
    const [objects] = await setup.query('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE()')
    if (objects.length) throw new Error('La base de integración debe estar vacía.')
    await setup.query(await readFile(path.join(project, 'mysql-migration', 'schema.sql'), 'utf8'))
  } finally {
    await setup.end()
  }
  const directory = await mkdtemp(path.join(os.tmpdir(), 'unfocus-storage-test-'))
  const port = await availablePort()
  const base = `http://127.0.0.1:${port}`
  const email = 'admin@example.test'
  const password = 'testing-only-password-123'
  const paymentFixture = path.join(directory, 'payments.json')
  await writeFile(paymentFixture, '{}')
  const testEnv = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
    TEMP: process.env.TEMP,
    NODE_ENV: 'test',
    USD_ARS_RATE: '1000',
    PORT: String(port),
    DB_HOST: process.env.DB_HOST,
    DB_PORT: process.env.DB_PORT,
    DB_NAME: process.env.DB_NAME,
    DB_USER: process.env.DB_USER,
    DB_PASSWORD: process.env.DB_PASSWORD,
    TEST_PAYMENT_FIXTURE: paymentFixture,
    MP_ACCESS_TOKEN: 'test-token-not-used-with-real-service',
    MP_ENVIRONMENT: 'test',
    PASSWORD_RESET_HMAC_SECRET: 'integration-test-secret-not-for-production',
    UPLOAD_DIR: path.join(directory, 'uploads'),
    ADMIN_EMAIL: email,
    ADMIN_PASSWORD: password,
    CORREO_ARGENTINO_API_KEY: 'test-api-key',
    CORREO_ARGENTINO_AGREEMENT: 'test-agreement',
  }
  let child
  let output = ''
  async function stopServer() {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve))
      child.kill()
      await exited
    }
  }
  async function startServer() {
    child = spawn(process.execPath, ['--import', pathToFileURL(path.join(project, 'server', 'test-fixtures', 'mock-payments.mjs')).href, 'server/index.mjs'], {
      cwd: project,
      env: testEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    child.stdout.on('data', (data) => { output += data })
    child.stderr.on('data', (data) => { output += data })
    let ready = false
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (child.exitCode !== null) throw new Error(`El servidor terminó al iniciar: ${output}`)
      try {
        const response = await fetch(`${base}/api/health`)
        if (response.ok) {
          ready = true
          break
        }
      } catch {
        await delay(100)
      }
    }
    assert.ok(ready, `El servidor no inició: ${output}`)
  }
  t.after(async () => {
    if (child) await stopServer()
    await rm(directory, { recursive: true, force: true })
  })
  await startServer()

  await t.test('sirve las páginas HTML y Markdown en modo producción', async (productionTest) => {
    try {
      await access(path.join(project, 'dist', 'index.html'))
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
      productionTest.skip('Ejecuta npm run build antes de probar las páginas de producción.')
      return
    }
    const productionPort = await availablePort()
    const productionBase = `http://127.0.0.1:${productionPort}`
    const production = spawn(process.execPath, ['server/index.mjs'], {
      cwd: project,
      env: { ...testEnv, PORT: String(productionPort), NODE_ENV: 'production', HOME: directory, PUBLIC_BASE_URL: 'https://example.test', ADMIN_EMAIL: '', ADMIN_PASSWORD: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let productionOutput = ''
    production.stdout.on('data', (data) => { productionOutput += data })
    production.stderr.on('data', (data) => { productionOutput += data })
    try {
      let productionReady = false
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (production.exitCode !== null) throw new Error(`El servidor de producción terminó al iniciar: ${productionOutput}`)
        try {
          if ((await fetch(`${productionBase}/api/health`)).ok) {
            productionReady = true
            break
          }
        } catch {
          await delay(100)
        }
      }
      assert.ok(productionReady, `El servidor de producción no inició: ${productionOutput}`)
      const home = await fetch(productionBase)
      assert.equal(home.status, 200)
      assert.match(await home.text(), /UnFocus/)
      const legal = await fetch(`${productionBase}/?legal=terminos`)
      assert.equal(legal.status, 200)
      const markdown = await fetch(productionBase, { headers: { Accept: 'text/markdown' } })
      assert.equal(markdown.status, 200)
      assert.match(markdown.headers.get('content-type'), /text\/markdown/)
      assert.match(await markdown.text(), /UnFocus/)
      const missing = await fetch(`${productionBase}/pagina-inexistente`)
      assert.equal(missing.status, 404)
    } finally {
      if (production.exitCode === null && production.signalCode === null) {
        const exited = new Promise((resolve) => production.once('exit', resolve))
        production.kill()
        await exited
      }
    }
  })

  async function request(url, { method = 'GET', body, cookie } = {}) {
    const response = await fetch(`${base}${url}`, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const text = await response.text()
    let parsedBody
    try {
      parsedBody = JSON.parse(text)
    } catch {
      throw new Error(`${method} ${url} devolvió HTTP ${response.status} sin JSON: ${text.slice(0, 500)}`)
    }
    return { status: response.status, body: parsedBody, cookie: response.headers.get('set-cookie')?.split(';')[0] }
  }

  const login = await request('/api/auth/login', { method: 'POST', body: { email, password } })
  assert.equal(login.status, 200)
  assert.ok(login.cookie)
  const regret = await request('/api/regret-requests', {
    method: 'POST',
    body: { name: 'Cliente de prueba', email: 'cliente@example.test', reference: 'UF-TEST01' },
  })
  assert.equal(regret.status, 201)
  assert.match(regret.body.requestCode, /^AR-\d+$/)
  assert.equal(regret.body.customerNotified, false)
  const messages = await request('/api/admin/contact-messages', { cookie: login.cookie })
  assert.ok(messages.body.messages.some((message) => `AR-${message.id}` === regret.body.requestCode))
  const privateSettings = await request('/api/admin/shipping-settings')
  assert.equal(privateSettings.status, 403)
  const shipping = await request('/api/admin/shipping-settings', { cookie: login.cookie })
  assert.equal(shipping.status, 200)
  assert.equal(JSON.stringify(shipping.body).includes('test-api-key'), false)
  const shippingData = {
    ...shipping.body.settings, senderName: 'Tienda', senderEmail: 'envios@example.test',
    senderStreet: 'Calle', senderStreetNumber: '123', senderCity: 'Localidad',
    senderProvinceCode: 'b', senderZipCode: '1757',
    parcelWeightGrams: '800', parcelHeightCm: '6',
  }
  const savedShipping = await request('/api/admin/shipping-settings', { method: 'PUT', cookie: login.cookie, body: shippingData })
  assert.equal(savedShipping.status, 200, JSON.stringify(savedShipping.body))
  assert.equal(savedShipping.body.settings.senderProvinceCode, 'B')
  const correoStatus = await request('/api/admin/correo-argentino/status', { cookie: login.cookie })
  assert.equal(correoStatus.body.configured, true)
  const invalidShipping = await request('/api/admin/shipping-settings', {
    method: 'PUT', cookie: login.cookie, body: { ...shippingData, senderZipCode: 'inválido' },
  })
  assert.equal(invalidShipping.status, 400)
  const reloadedShipping = await request('/api/admin/shipping-settings', { cookie: login.cookie })
  assert.equal(reloadedShipping.body.settings.senderZipCode, '1757')
  const clearedShipping = await request('/api/admin/shipping-settings', { method: 'PUT', cookie: login.cookie, body: { ...shippingData, senderName: '' } })
  assert.equal(clearedShipping.status, 200)
  const incompleteStatus = await request('/api/admin/correo-argentino/status', { cookie: login.cookie })
  assert.equal(incompleteStatus.body.configured, false)
  assert.ok(incompleteStatus.body.missing.includes('CORREO_SENDER_NAME'))
  const restoredShipping = await request('/api/admin/shipping-settings', { method: 'PUT', cookie: login.cookie, body: shippingData })
  assert.equal(restoredShipping.status, 200)
  const publicConfig = await request('/api/config')
  assert.equal(JSON.stringify(publicConfig.body).includes('envios@example.test'), false)
  const settings = await request('/api/admin/settings', { cookie: login.cookie })
  assert.equal(settings.status, 200)
  const configured = await request('/api/admin/settings', {
    method: 'PUT',
    cookie: login.cookie,
    body: { ...settings.body.settings, shippingCostArs: 250, freeShippingThresholdArs: 1100, pickupAddress: 'Tienda', transferHolder: 'Tienda', transferAlias: 'tienda.test' },
  })
  assert.equal(configured.status, 200)

  const image = (index) => ({ src: `/gifts/tarjeta-${index}.svg`, alt: `Vista ${index}` })
  const created = await request('/api/admin/products', {
    method: 'POST',
    cookie: login.cookie,
    body: {
      name: 'Producto de prueba',
      slug: 'producto-prueba',
      category: 'Prueba',
      price: 1000,
      stockBySize: { M: 1 },
      composition: 'Algodón',
      description: 'Descripción',
      designDescription: 'Diseño',
      gallery: [image(1), image(2), image(3)],
    },
  })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const id = created.body.product.id
  const deliveryOrder = await request('/api/orders', {
    method: 'POST',
    body: {
      guest: { name: 'Cliente de prueba', email: 'delivery@example.test' },
      paymentMethod: 'transfer', acceptTerms: true,
      items: [{ productId: id, quantity: 1, size: 'M' }],
      shipping: { method: 'delivery', name: 'Cliente de prueba', phone: '12345678', street: 'Calle 123', city: 'Localidad', province: 'Buenos Aires', postalCode: '1757', costArs: 0 },
    },
  })
  assert.equal(deliveryOrder.status, 201, JSON.stringify(deliveryOrder.body))
  assert.equal(deliveryOrder.body.order.shippingCostArs, 250)
  assert.equal(deliveryOrder.body.order.totalArs, 1250)
  const deliveryPaid = await request(`/api/admin/orders/${deliveryOrder.body.order.id}/status`, {
    method: 'PATCH', cookie: login.cookie, body: { status: 'paid' },
  })
  assert.equal(deliveryPaid.status, 200)
  const connection = await mysql.createConnection(mysqlConfig(process.env))
  try {
    await connection.execute('UPDATE orders SET mc_imported_at = ? WHERE id = ?', ['2026-01-01 00:00:00', deliveryOrder.body.order.id])
  } finally {
    await connection.end()
  }
  const duplicateShipment = await request(`/api/admin/orders/${deliveryOrder.body.order.id}/correo-argentino`, {
    method: 'POST', cookie: login.cookie,
  })
  assert.equal(duplicateShipment.status, 400)
  assert.match(duplicateShipment.body.error, /importado a MiCorreo/)
  const deliveryCancelled = await request(`/api/admin/orders/${deliveryOrder.body.order.id}/status`, {
    method: 'PATCH', cookie: login.cookie, body: { status: 'cancelled' },
  })
  assert.equal(deliveryCancelled.status, 200)
  const unauthorizedRates = await request('/api/admin/province-shipping-rates')
  assert.equal(unauthorizedRates.status, 403)
  const provinceRates = { 'Buenos Aires': { baseArs: 300, marginArs: 30 }, Chaco: { baseArs: 0, marginArs: 0 } }
  const savedRates = await request('/api/admin/province-shipping-rates', {
    method: 'PUT', cookie: login.cookie, body: { rates: provinceRates },
  })
  assert.equal(savedRates.status, 200)
  const invalidRates = await request('/api/admin/province-shipping-rates', {
    method: 'PUT', cookie: login.cookie, body: { rates: { Chaco: { baseArs: -1, marginArs: 10 } } },
  })
  assert.equal(invalidRates.status, 400)
  const reloadedRates = await request('/api/admin/province-shipping-rates', { cookie: login.cookie })
  assert.deepEqual(reloadedRates.body.rates, provinceRates)
  const updatedConfig = await request('/api/config')
  assert.deepEqual(updatedConfig.body.shipping.provinceCostsArs, { 'Buenos Aires': 330, Chaco: 0 })
  assert.equal(JSON.stringify(updatedConfig.body).includes('baseArs'), false)
  const stalePreference = await request('/api/payments/create-preference', {
    method: 'POST', cookie: login.cookie,
    body: {
      acceptTerms: true, expectedShippingCostArs: 250,
      items: [{ productId: id, quantity: 1, size: 'M' }],
      shipping: { method: 'delivery', name: 'Cliente de prueba', phone: '12345678', street: 'Calle 123', city: 'Localidad', province: 'Buenos Aires', postalCode: '1757' },
    },
  })
  assert.equal(stalePreference.status, 400)
  assert.match(stalePreference.body.error, /costo de envío cambió/)
  const preference = await request('/api/payments/create-preference', {
    method: 'POST',
    body: {
      guest: { name: 'Cliente de prueba', email: 'mp-delivery@example.test' },
      acceptTerms: true, expectedShippingCostArs: 330,
      items: [{ productId: id, quantity: 1, size: 'M' }],
      shipping: { method: 'delivery', name: 'Cliente de prueba', phone: '12345678', street: 'Calle 123', city: 'Localidad', province: 'Buenos Aires', postalCode: '1757', costArs: 0 },
    },
  })
  assert.equal(preference.status, 200, JSON.stringify(preference.body))
  assert.equal(preference.body.order.shippingCostArs, 330)
  assert.equal(preference.body.order.totalArs, 1330)
  const preferenceCancelled = await request(`/api/admin/orders/${preference.body.order.id}/status`, {
    method: 'PATCH', cookie: login.cookie, body: { status: 'cancelled' },
  })
  assert.equal(preferenceCancelled.status, 200)
  const freeShippingSettings = await request('/api/admin/settings', {
    method: 'PUT', cookie: login.cookie, body: { ...configured.body.settings, freeShippingThresholdArs: 1000 },
  })
  assert.equal(freeShippingSettings.status, 200)
  const freeDelivery = await request('/api/orders', {
    method: 'POST', cookie: login.cookie,
    body: {
      paymentMethod: 'transfer', acceptTerms: true,
      items: [{ productId: id, quantity: 1, size: 'M' }],
      shipping: { method: 'delivery', name: 'Cliente de prueba', phone: '12345678', street: 'Calle 123', city: 'Localidad', province: 'Buenos Aires', postalCode: '1757' },
    },
  })
  assert.equal(freeDelivery.status, 201, JSON.stringify(freeDelivery.body))
  assert.equal(freeDelivery.body.order.shippingCostArs, 0)
  const freeDeliveryCancelled = await request(`/api/admin/orders/${freeDelivery.body.order.id}/status`, {
    method: 'PATCH', cookie: login.cookie, body: { status: 'cancelled' },
  })
  assert.equal(freeDeliveryCancelled.status, 200)
  const restoredStoreSettings = await request('/api/admin/settings', {
    method: 'PUT', cookie: login.cookie, body: configured.body.settings,
  })
  assert.equal(restoredStoreSettings.status, 200)
  const repeatedItem = { productId: id, quantity: 1, size: 'M' }
  const duplicateAttempt = await request('/api/orders', {
    method: 'POST',
    body: {
      guest: { name: 'Cliente de prueba', email: 'duplicate@example.test' },
      paymentMethod: 'transfer',
      acceptTerms: true,
      items: [repeatedItem, repeatedItem],
      shipping: { method: 'pickup', name: 'Cliente de prueba', phone: '12345678' },
    },
  })
  assert.equal(duplicateAttempt.status, 400)
  const unchanged = await request('/api/products/producto-prueba')
  assert.equal(unchanged.body.product.stockBySize.M, 1)
  const order = (guestEmail) => request('/api/orders', {
    method: 'POST',
    body: {
      guest: { name: 'Cliente de prueba', email: guestEmail },
      paymentMethod: 'transfer',
      acceptTerms: true,
      items: [{ productId: id, quantity: 1, size: 'M' }],
      shipping: { method: 'pickup', name: 'Cliente de prueba', phone: '12345678' },
    },
  })
  const attempts = await Promise.all([order('first@example.test'), order('second@example.test')])
  assert.deepEqual(attempts.map((result) => result.status).sort(), [201, 400])
  const succeeded = attempts.find((result) => result.status === 201)
  const soldOut = await request('/api/products/producto-prueba')
  assert.equal(soldOut.body.product.stockBySize.M, 0)
  const cancelled = await request(`/api/admin/orders/${succeeded.body.order.id}/status`, {
    method: 'PATCH',
    cookie: login.cookie,
    body: { status: 'cancelled' },
  })
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body))
  const restored = await request('/api/products/producto-prueba')
  assert.equal(restored.body.product.stockBySize.M, 1)

  const paidAttempt = await order('paid@example.test')
  assert.equal(paidAttempt.status, 201)
  const paid = await request(`/api/admin/orders/${paidAttempt.body.order.id}/status`, {
    method: 'PATCH',
    cookie: login.cookie,
    body: { status: 'paid' },
  })
  assert.equal(paid.status, 200)
  const report = await request('/api/admin/reports?days=30', { cookie: login.cookie })
  assert.equal(report.status, 200)
  assert.equal(report.body.orders, 1)
  assert.equal(report.body.revenue, 1000)
  assert.equal(report.body.topProducts[0].units, 1)
  const paidCancelled = await request(`/api/admin/orders/${paidAttempt.body.order.id}/status`, {
    method: 'PATCH',
    cookie: login.cookie,
    body: { status: 'cancelled' },
  })
  assert.equal(paidCancelled.status, 200)
  const restoredAfterPaid = await request('/api/products/producto-prueba')
  assert.equal(restoredAfterPaid.body.product.stockBySize.M, 1)
  const payment = { id: 123, status: 'approved', transaction_amount: 1000, currency_id: 'ARS' }
  await writeFile(paymentFixture, JSON.stringify({ 123: { ...payment, external_reference: paidAttempt.body.order.reference } }))
  const verified = await request('/api/payments/verify-return?payment_id=123')
  assert.equal(verified.status, 200, JSON.stringify(verified.body))
  assert.equal(verified.body.orderStatus, 'paid')
  const verifiedAgain = await request('/api/payments/verify-return?payment_id=123')
  assert.equal(verifiedAgain.body.orderStatus, 'paid')
  await writeFile(paymentFixture, JSON.stringify({ 123: { ...payment, external_reference: succeeded.body.order.reference } }))
  const wrongOrder = await request('/api/payments/verify-return?payment_id=123')
  assert.equal(wrongOrder.status, 500)
  const listed = await request('/api/admin/orders', { cookie: login.cookie })
  assert.equal(listed.body.orders.find((entry) => entry.id === succeeded.body.order.id).status, 'cancelled')
  const cancelledVerified = await request(`/api/admin/orders/${paidAttempt.body.order.id}/status`, {
    method: 'PATCH', cookie: login.cookie, body: { status: 'cancelled' },
  })
  assert.equal(cancelledVerified.status, 200)

  const secondProduct = await request('/api/admin/products', {
    method: 'POST',
    cookie: login.cookie,
    body: {
      name: 'Producto con cupón', slug: 'producto-cupon', category: 'Prueba', price: 1000,
      stockBySize: { M: 2 }, composition: 'Algodón', description: 'Descripción',
      designDescription: 'Diseño', gallery: [image(1), image(2), image(3)],
    },
  })
  assert.equal(secondProduct.status, 201, JSON.stringify(secondProduct.body))
  const coupon = await request('/api/admin/coupons', {
    method: 'POST', cookie: login.cookie,
    body: { code: 'UNUSO', type: 'fixed', value: 100, maxUses: 1 },
  })
  assert.equal(coupon.status, 201, JSON.stringify(coupon.body))
  const couponOrder = (guestEmail) => request('/api/orders', {
    method: 'POST',
    body: {
      guest: { name: 'Cliente de prueba', email: guestEmail },
      paymentMethod: 'transfer', acceptTerms: true, couponCode: 'UNUSO',
      items: [{ productId: secondProduct.body.product.id, quantity: 1, size: 'M' }],
      shipping: { method: 'pickup', name: 'Cliente de prueba', phone: '12345678' },
    },
  })
  const couponAttempts = await Promise.all([couponOrder('coupon1@example.test'), couponOrder('coupon2@example.test')])
  assert.deepEqual(couponAttempts.map((attempt) => attempt.status).sort(), [201, 400])
  const couponProduct = await request('/api/products/producto-cupon')
  assert.equal(couponProduct.body.product.stockBySize.M, 1)

  const products = await request('/api/products')
  const giftProduct = products.body.products.find((product) => product.isGiftCard)
  assert.ok(giftProduct)
  // El escenario previo agota los límites por IP; la sesión y los datos permanecen en la base.
  await stopServer()
  await startServer()
  const giftOrder = await request('/api/orders', {
    method: 'POST',
    body: {
      guest: { name: 'Cliente de prueba', email: 'gift@example.test' },
      paymentMethod: 'transfer', acceptTerms: true,
      items: [{ productId: giftProduct.id, quantity: 1, size: '30000' }],
    },
  })
  assert.equal(giftOrder.status, 201, JSON.stringify(giftOrder.body))
  const giftPaid = await request(`/api/admin/orders/${giftOrder.body.order.id}/status`, {
    method: 'PATCH', cookie: login.cookie, body: { status: 'paid' },
  })
  assert.equal(giftPaid.status, 200, JSON.stringify(giftPaid.body))
  const cards = await request('/api/admin/gift-cards', { cookie: login.cookie })
  assert.equal(cards.body.giftCards.length, 1)
  const spentOrder = await request('/api/orders', {
    method: 'POST',
    body: {
      guest: { name: 'Cliente de prueba', email: 'card@example.test' },
      paymentMethod: 'transfer', acceptTerms: true, giftCardCode: cards.body.giftCards[0].code,
      items: [{ productId: id, quantity: 1, size: 'M' }],
      shipping: { method: 'pickup', name: 'Cliente de prueba', phone: '12345678' },
    },
  })
  assert.equal(spentOrder.status, 201, JSON.stringify(spentOrder.body))
  assert.equal(spentOrder.body.order.status, 'paid')
  const card = await request('/api/gift-cards/validate', { method: 'POST', body: { code: cards.body.giftCards[0].code } })
  assert.equal(card.status, 200, JSON.stringify(card.body))
  assert.equal(card.body.balanceArs, 29000)
  const cancelSpentGift = await request(`/api/admin/orders/${giftOrder.body.order.id}/status`, {
    method: 'PATCH', cookie: login.cookie, body: { status: 'cancelled' },
  })
  assert.equal(cancelSpentGift.status, 409)

  const generated = await request('/api/admin/gift-cards', {
    method: 'POST', cookie: login.cookie, body: { amount: 50000, quantity: 2 },
  })
  assert.equal(generated.status, 201, JSON.stringify(generated.body))
  assert.equal(generated.body.generated.length, 2)
  assert.match(generated.body.generated[0].code, /^GC-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/)
  const claimed = await request('/api/account/gift-cards', {
    method: 'POST', cookie: login.cookie, body: { code: generated.body.generated[0].code },
  })
  assert.equal(claimed.status, 200, JSON.stringify(claimed.body))
  assert.equal(claimed.body.giftCards.some((entry) => entry.code === generated.body.generated[0].code), true)
  const publicValidation = await request('/api/gift-cards/validate', {
    method: 'POST', body: { code: generated.body.generated[0].code },
  })
  assert.equal(publicValidation.status, 403)
  const ownerValidation = await request('/api/gift-cards/validate', {
    method: 'POST', cookie: login.cookie, body: { code: generated.body.generated[0].code },
  })
  assert.equal(ownerValidation.status, 200)
  assert.equal(ownerValidation.body.balanceArs, 50000)

  const savedCart = await request('/api/cart-sessions', {
    method: 'POST',
    cookie: login.cookie,
    body: { items: [{ productId: id, size: 'M', quantity: 1 }] },
  })
  assert.equal(savedCart.status, 200, JSON.stringify(savedCart.body))
  assert.match(savedCart.body.token, /^[a-f0-9]{64}$/)
  const recoveredCart = await request(`/api/cart-sessions/${savedCart.body.token}`)
  assert.equal(recoveredCart.status, 200, JSON.stringify(recoveredCart.body))
  assert.deepEqual(recoveredCart.body.items, [{ productId: id, size: 'M', quantity: 1 }])
  const completedCart = await request('/api/cart-sessions', {
    method: 'POST',
    body: { token: savedCart.body.token, items: [] },
  })
  assert.equal(completedCart.status, 200)
})
