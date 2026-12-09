const escapeHtml = (value) => String(value ?? '').replace(/[<>&"']/g, (char) => ({
  '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;',
})[char])

const link = (url) => {
  const parsed = new URL(url)
  const isLocalHttp = parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname)
  if ((!isLocalHttp && parsed.protocol !== 'https:') || parsed.username || parsed.password) throw new Error('Los enlaces de correo deben usar HTTPS sin credenciales.')
  return escapeHtml(parsed.href)
}

const paragraph = (text) => `<p style="margin:0 0 16px;line-height:1.6;">${escapeHtml(text)}</p>`
const textParagraphs = (text) => text.split(/\n{2,}/).map((part) => `<p style="margin:0 0 16px;line-height:1.6;">${escapeHtml(part).replace(/\n/g, '<br>')}</p>`).join('')
const heading = (text) => `<h2 style="margin:0 0 14px;color:#1735a0;font-size:19px;line-height:1.3;">${escapeHtml(text)}</h2>`
const button = (text, url) => `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:22px 0;"><tr><td bgcolor="#c2212e" style="border-radius:24px;"><a href="${link(url)}" style="display:inline-block;padding:13px 22px;color:#ffffff;font-weight:bold;text-decoration:none;">${escapeHtml(text)}</a></td></tr></table>`
const panel = (content) => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;background:#f3f8fa;border-left:4px solid #0092d2;"><tr><td style="padding:18px 20px;">${content}</td></tr></table>`

const productItem = (item) => {
  const productUrl = item.productUrl ? link(item.productUrl) : ''
  const image = item.imageUrl ? `<img src="${link(item.imageUrl)}" alt="${escapeHtml(item.name)}" width="90" style="display:block;width:90px;max-width:100%;height:auto;">` : ''
  const name = escapeHtml(item.name)
  const linkedName = productUrl ? `<a href="${productUrl}" style="color:#1735a0;font-weight:bold;text-decoration:underline;">${name}</a>` : `<strong>${name}</strong>`
  const linkedImage = productUrl && image ? `<a href="${productUrl}">${image}</a>` : image
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${image ? `<td width="90" valign="top" style="padding:0 16px 14px 0;">${linkedImage}</td>` : ''}<td valign="top" style="padding:0 0 14px;line-height:1.5;">${linkedName}<br><span style="color:#566260;">${escapeHtml(item.details)}</span></td></tr></table>`
}

export function productEmailItem({ name, details, slug, imagePath, productId }, baseUrl) {
  const base = baseUrl.replace(/\/+$/, '')
  if (imagePath && !/^\/(?:uploads|gifts)\/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp|svg)$/.test(imagePath)) {
    console.warn('Product image unavailable for email', { productId })
  }
  return {
    name,
    details,
    ...(slug ? { productUrl: `${base}/?producto=${encodeURIComponent(slug)}` } : {}),
    ...(/^\/(?:uploads|gifts)\/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp|svg)$/.test(imagePath || '') ? { imageUrl: `${base}${imagePath}` } : {}),
  }
}

const productPanel = (items) => heading('Tu selección') + panel(items.map(productItem).join(''))

const orderTitles = {
  created: ['Pedido registrado', 'Registramos tu pedido'],
  paid: ['Pago confirmado', 'Recibimos tu pago'],
  shipped: ['Pedido despachado', 'Tu pedido está en camino'],
  cancelled: ['Pedido cancelado', 'Tu pedido fue cancelado'],
}

function renderOrder(data) {
  const titles = orderTitles[data.status]
  if (!titles) throw new Error('Estado de pedido no válido.')
  const [label, title] = titles
  if (data.bodyText) {
    let body = data.bodyBeforeItems !== undefined
      ? textParagraphs(data.bodyBeforeItems) + (data.items?.length ? productPanel(data.items) : '') + textParagraphs(data.bodyAfterItems)
      : textParagraphs(data.bodyText) + (data.items?.length ? productPanel(data.items) : '')
    if (data.status === 'shipped' && data.trackingUrl) {
      const trackingUrl = URL.canParse(data.trackingUrl) ? new URL(data.trackingUrl) : null
      if (trackingUrl?.protocol === 'https:' && !trackingUrl.username && !trackingUrl.password) body += button('Seguir mi pedido', data.trackingUrl)
      else console.warn('El enlace de seguimiento no se puede mostrar como botón seguro en el correo.')
    }
    return { label, title, body }
  }
  let body = paragraph(`Hola ${data.name},`)
  if (data.status === 'cancelled') {
    body += paragraph(`Tu pedido ${data.reference} fue cancelado y el stock quedó liberado. Si ya pagaste o crees que es un error, responde a este correo.`)
  } else {
    const messages = {
      created: `Registramos tu pedido ${data.reference}. Está pendiente de pago.`,
      paid: `Confirmamos el pago de tu pedido ${data.reference}.`,
      shipped: `Despachamos tu pedido ${data.reference}.`,
    }
    body += paragraph(messages[data.status])
    if (data.items?.length) body += productPanel(data.items)
    if (data.total) body += paragraph(`Total: ${data.total}`)
    if (data.delivery) body += paragraph(data.delivery)
    if (data.paymentInstructions && data.status === 'created') body += panel(heading('Cómo pagar') + paragraph(data.paymentInstructions))
    if (data.giftCardDetails && data.status === 'paid') body += panel(heading('Tu tarjeta de regalo') + paragraph(data.giftCardDetails))
    if (data.trackingCode && data.status === 'shipped') body += paragraph(`Código de seguimiento: ${data.trackingCode}`)
    if (data.trackingUrl && data.status === 'shipped') body += button('Seguir mi pedido', data.trackingUrl)
    else if (data.accountUrl) body += button('Ver mi cuenta', data.accountUrl)
  }
  if (data.status === 'cancelled' && data.items?.length) body += productPanel(data.items)
  return { label, title, body }
}

function renderContent(kind, data) {
  if (kind === 'order') return renderOrder(data)
  if (kind === 'reset') {
    if (!/^\d{6}$/.test(data.code)) throw new Error('El código de ejemplo debe tener seis dígitos.')
    return {
      label: 'Seguridad de tu cuenta',
      title: 'Restablece tu contraseña',
      body: paragraph(`Hola ${data.name},`) + paragraph('Recibimos una solicitud para restablecer tu contraseña. Ingresa este código en la pantalla de recuperación:')
        + panel(`<p style="margin:0;text-align:center;color:#1735a0;font-size:32px;font-weight:bold;letter-spacing:5px;">${escapeHtml(data.code)}</p>`)
        + paragraph('El código vence en 30 minutos. Si no fuiste tú, ignora este correo.'),
    }
  }
  if (kind === 'welcome') return {
    label: 'Tu espacio UnFocus',
    title: 'Qué bueno tenerte acá',
    body: paragraph(`Hola ${data.name},`) + paragraph('Tu cuenta ya está lista. Desde ella puedes seguir tus pedidos, guardar favoritos y retomar pagos pendientes.') + button('Conocer mi cuenta', data.accountUrl),
  }
  if (kind === 'cart') return {
    label: 'Tu selección',
    title: 'Tus prendas te esperan',
    body: paragraph('Hola,') + paragraph('Guardamos estas prendas en tu bolsa:')
      + panel(data.items.map(productItem).join('')) + paragraph(`Retoma tu compra y revisa la disponibilidad actual. El enlace vence en ${data.recoveryDays ?? 30} días.`) + button('Volver a mi bolsa', data.recoveryUrl),
  }
  if (kind === 'restock') return {
    label: 'Una buena noticia',
    title: 'Volvió a estar disponible',
    body: paragraph(`${data.product}, talle ${data.size}, volvió a tener stock.`) + (data.item ? panel(productItem(data.item)) : '') + paragraph('Visita la tienda para ver la prenda.') + button('Ver la prenda', data.productUrl),
  }
  throw new Error('Tipo de correo no válido.')
}

export function renderEmailPreview(kind, data, { logoUrl } = {}) {
  const { label, title, body } = renderContent(kind, data)
  const logo = logoUrl ? link(logoUrl) : 'logo.png'
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)} | UnFocus</title></head>
<body style="margin:0;padding:0;background:#eef1ef;color:#1c2321;font-family:Arial,Helvetica,sans-serif;font-size:15px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#eef1ef;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#ffffff;">
<tr><td style="padding:25px 28px;border-bottom:1px solid #d8dfdc;"><img src="${logo}" width="155" alt="UnFocus" style="display:block;width:155px;max-width:100%;height:auto;"></td></tr>
<tr><td style="padding:30px 28px 12px;"><p style="margin:0 0 12px;color:#0092d2;font-size:12px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;">${escapeHtml(label)}</p><h1 style="margin:0 0 24px;color:#1735a0;font-size:28px;line-height:1.2;">${escapeHtml(title)}</h1>${body}</td></tr>
<tr><td style="padding:24px 28px;background:#1735a0;color:#ffffff;"><p style="margin:0 0 6px;font-weight:bold;">Equipo UnFocus</p><p style="margin:0;line-height:1.5;">Busca claridad. Abraza tu esencia.</p></td></tr>
</table></td></tr></table></body></html>`
}

export function createEmailMessage({ to, subject, text, replyTo, fromName, fromEmail, template, baseUrl }) {
  const html = template ? renderEmailPreview(template.kind, template.data, { logoUrl: `${baseUrl.replace(/\/+$/, '')}/email-logo.png` }) : undefined
  return { from: { name: fromName, address: fromEmail }, to, subject, text, ...(html ? { html } : {}), ...(replyTo ? { replyTo } : {}) }
}
