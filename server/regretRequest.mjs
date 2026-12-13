export function createRegretRequestHandler({ database, sendMail, contactEmail }) {
  return async (request, response) => {
    const name = typeof request.body?.name === 'string' ? request.body.name.trim() : ''
    const email = typeof request.body?.email === 'string' ? request.body.email.trim().toLowerCase() : ''
    const reference = typeof request.body?.reference === 'string' ? request.body.reference.trim().replace(/[\r\n]+/g, ' ') : ''
    const reason = typeof request.body?.reason === 'string' ? request.body.reason.trim() : ''
    if (name.length < 2 || name.length > 80) return response.status(400).json({ error: 'Escribe un nombre de entre 2 y 80 caracteres.' })
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return response.status(400).json({ error: 'Escribe un correo válido.' })
    if (reference.length < 6 || reference.length > 40) return response.status(400).json({ error: 'Escribe un número de pedido válido.' })
    if (reason.length > 1000) return response.status(400).json({ error: 'El motivo no puede superar 1000 caracteres.' })

    const subject = `Botón de arrepentimiento · Pedido ${reference}`
    const message = `Solicitud de revocación de compra.\nPedido: ${reference}\n\nMotivo: ${reason || 'No indicado'}`
    const result = await database.prepare('INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)').run(name, email, subject, message)
    const id = Number(result.lastInsertRowid)
    const requestCode = `AR-${id}`
    const adminNotified = await sendMail({
      to: contactEmail(),
      subject: `Solicitud de arrepentimiento ${requestCode}`,
      text: `Solicitud: ${requestCode}\nNombre: ${name}\nCorreo: ${email}\n\n${message}`,
      replyTo: email,
      fromName: 'UnFocus · Contacto',
    })
    if (adminNotified) {
      try {
        await database.prepare('UPDATE contact_messages SET email_sent = 1 WHERE id = ?').run(id)
      } catch (error) {
        console.error(`No se pudo actualizar el estado del correo de la solicitud ${requestCode}:`, error)
      }
    }
    else console.error(`No se pudo enviar al administrador la solicitud ${requestCode}; quedó registrada en el panel.`)

    const customerNotified = await sendMail({
      to: email,
      subject: `Solicitud de arrepentimiento ${requestCode}`,
      text: `Recibimos tu solicitud de arrepentimiento para el pedido ${reference}.\n\nTu código de seguimiento es ${requestCode}. Conserva este código; nuestro equipo se contactará contigo para coordinar los próximos pasos.`,
    })
    if (!customerNotified) console.error(`No se pudo enviar el acuse de la solicitud ${requestCode} al cliente.`)
    response.status(201).json({ ok: true, requestCode, customerNotified })
  }
}
