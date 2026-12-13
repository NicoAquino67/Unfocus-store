import assert from 'node:assert/strict'
import test from 'node:test'
import { createRegretRequestHandler } from './regretRequest.mjs'

function fixture(delivery = [true, true]) {
  const statements = []
  const emails = []
  const database = {
    prepare(sql) {
      return { run: async (...values) => {
        statements.push({ sql, values })
        return { lastInsertRowid: 42 }
      } }
    },
  }
  const sendMail = async (message) => {
    emails.push(message)
    return delivery[emails.length - 1]
  }
  const response = {
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this },
  }
  return { handler: createRegretRequestHandler({ database, sendMail, contactEmail: () => 'admin@example.test' }), response, statements, emails }
}

test('registra una solicitud sin cuenta ni motivo y entrega el mismo código al cliente', async () => {
  const { handler, response, statements, emails } = fixture()
  await handler({ body: { name: 'Cliente', email: 'CLIENTE@example.test', reference: 'UF-123456' } }, response)
  assert.equal(response.statusCode, 201)
  assert.deepEqual(response.body, { ok: true, requestCode: 'AR-42', customerNotified: true })
  assert.match(statements[0].values[3], /Motivo: No indicado/)
  assert.equal(statements[1].values[0], 42)
  assert.equal(emails[1].to, 'cliente@example.test')
  assert.match(emails[1].text, /AR-42/)
})

test('informa el identificador aunque falle el correo sin afirmar que se envió', async () => {
  const { handler, response, statements } = fixture([false, false])
  await handler({ body: { name: 'Cliente', email: 'cliente@example.test', reference: 'UF-123456' } }, response)
  assert.equal(response.statusCode, 201)
  assert.equal(response.body.requestCode, 'AR-42')
  assert.equal(response.body.customerNotified, false)
  assert.equal(statements.length, 1)
})

test('rechaza solicitudes incompletas sin guardar ni enviar correos', async () => {
  const { handler, response, statements, emails } = fixture()
  await handler({ body: { name: 'Cliente', email: 'inválido', reference: 'UF-123456' } }, response)
  assert.equal(response.statusCode, 400)
  assert.equal(statements.length, 0)
  assert.equal(emails.length, 0)
})

test('si falla el registro no se confirma ni se envía la solicitud', async () => {
  let sent = false
  const handler = createRegretRequestHandler({
    database: { prepare: () => ({ run: async () => { throw new Error('base no disponible') } }) },
    sendMail: async () => { sent = true },
    contactEmail: () => 'admin@example.test',
  })
  const response = { status() { assert.fail('No debe confirmar un registro fallido') } }
  await assert.rejects(handler({ body: { name: 'Cliente', email: 'cliente@example.test', reference: 'UF-123456' } }, response), /base no disponible/)
  assert.equal(sent, false)
})
