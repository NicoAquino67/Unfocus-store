import { useState, type FormEvent, type ReactNode } from 'react'
import { Send } from 'lucide-react'
import { apiRequest, type StoreConfig } from './api'
import { legalPageKeys, legalPageTitles, type LegalPageKey } from './legalData'
import './LegalPages.css'

type LegalPageProps = {
  page: LegalPageKey
  store: StoreConfig['store'] | null
  onBack: () => void
  onOpenPage: (page: LegalPageKey) => void
  onOpenContact: () => void
}

function RegretForm({ store }: { store: StoreConfig['store'] | null }) {
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; isError?: boolean } | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSubmitting(true)
    setFeedback(null)
    const form = event.currentTarget
    const data = new FormData(form)
    const reference = String(data.get('reference') ?? '').trim()
    try {
      const result = await apiRequest<{ requestCode: string; customerNotified: boolean }>('/api/regret-requests', {
        method: 'POST',
        body: JSON.stringify({
          name: data.get('name'),
          email: data.get('email'),
          reference,
          reason: data.get('reason'),
        }),
      })
      form.reset()
      setFeedback({ message: `Registramos tu solicitud. Código: ${result.requestCode}. ${result.customerNotified ? 'También te enviamos el código por correo.' : 'No pudimos enviar el correo de confirmación; conserva este código y comunícate con nosotros si lo necesitas.'}` })
    } catch (requestError) {
      setFeedback({ message: requestError instanceof Error ? requestError.message : 'No se pudo enviar la solicitud.', isError: true })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <form className="contact-form legal-page__form" onSubmit={submit}>
      <label><span>Nombre y apellido</span><input name="name" required minLength={2} maxLength={80} autoComplete="name" /></label>
      <label><span>Correo electrónico de la compra</span><input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      <label><span>Número de pedido</span><input name="reference" required minLength={6} maxLength={40} placeholder="UF-2026-ABC123" /></label>
      <label><span>Motivo (opcional)</span><textarea name="reason" rows={3} maxLength={1000} /></label>
      {feedback && <p className={`contact-form__feedback${feedback.isError ? ' is-error' : ' is-sent'}`} role="status">{feedback.message}</p>}
      <button className="button button--coral" type="submit" disabled={isSubmitting}>{isSubmitting ? 'Enviando…' : 'Revocar mi compra'} <Send size={16} aria-hidden="true" /></button>
      {store?.email && <p className="legal-page__small">También puedes escribirnos a {store.email}.</p>}
    </form>
  )
}

const faqItems: { question: string; answer: ReactNode }[] = [
  { question: '¿Cómo puedo pagar?', answer: 'Con Mercado Pago (tarjetas, dinero en cuenta y cuotas según disponibilidad) o por transferencia bancaria cuando esté habilitada en el checkout.' },
  { question: '¿Puedo pagar en cuotas?', answer: 'Sí. Las cuotas disponibles las ves al pagar en Mercado Pago, según tu tarjeta y banco.' },
  { question: '¿Cómo pago por transferencia?', answer: 'Elige «Transferencia bancaria» al finalizar el pedido, transfiere el total con el código del pedido como concepto y envíanos el comprobante por correo. Confirmamos el pago manualmente.' },
  { question: '¿Necesito una cuenta para comprar?', answer: 'No. Puedes comprar como invitado con tu correo. Con una cuenta ves el historial y retomas pagos pendientes.' },
  { question: '¿Cuánto tarda y cuánto cuesta el envío?', answer: 'El costo se muestra antes de pagar y puede ser gratis desde cierto monto. Los plazos dependen del transporte y de tu zona. También puedes retirar en persona, si está disponible.' },
  { question: '¿Cómo sigo mi pedido?', answer: 'Cuando lo despachamos te enviamos el transporte y el código de seguimiento por correo y en tu cuenta (si compraste como invitado, solo por correo).' },
  { question: '¿Cómo elijo mi talle?', answer: 'Cada producto tiene una guía de talles con medidas en centímetros. Si dudas entre dos, elige el mayor para un calce más holgado.' },
  { question: 'Mi pago fue rechazado, ¿qué hago?', answer: 'Tu pedido queda pendiente y reservamos el stock. Desde tu cuenta puedes reintentar el pago. Tras varios rechazos, o pasados 3 días sin pago, el pedido se cancela y el stock se libera.' },
  { question: '¿Puedo cambiar una prenda?', answer: 'Sí, dentro de los 30 días corridos desde que la recibes, sin uso y con etiquetas. Escríbenos con tu número de pedido.' },
  { question: '¿Puedo arrepentirme de mi compra?', answer: 'Sí, tienes 10 días corridos desde la entrega o la celebración del contrato, lo que ocurra último, para revocarla sin dar motivos ni afrontar gastos.' },
  { question: '¿Cómo uso un cupón o una tarjeta de regalo?', answer: 'Ingresa el código en el último paso de la compra. Las tarjetas de regalo se pagan con saldo y cubren total o parcialmente el pedido; el saldo restante se paga con otro medio.' },
  { question: '¿Cómo me doy de baja del newsletter o de mi cuenta?', answer: 'Desde el botón de baja, en el pie de la página.' },
]

function FaqList({ onOpenContact }: { onOpenContact: () => void }) {
  return (
    <div className="faq-list">
      {faqItems.map((item) => (
        <details key={item.question} className="faq-item">
          <summary>{item.question}</summary>
          <p>{item.answer}</p>
        </details>
      ))}
      <p className="legal-page__small">¿No encuentras tu respuesta? <button type="button" onClick={onOpenContact}>Escríbenos</button>.</p>
    </div>
  )
}

function UnsubscribeForms({ store }: { store: StoreConfig['store'] | null }) {
  const [feedback, setFeedback] = useState<{ message: string; isError?: boolean } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const unsubscribe = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSubmitting(true)
    setFeedback(null)
    const form = event.currentTarget
    try {
      const result = await apiRequest<{ message: string }>('/api/newsletter/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ email: new FormData(form).get('email') }),
      })
      form.reset()
      setFeedback({ message: result.message })
    } catch (requestError) {
      setFeedback({ message: requestError instanceof Error ? requestError.message : 'No se pudo procesar la baja.', isError: true })
    } finally {
      setIsSubmitting(false)
    }
  }

  const requestAccountDeletion = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setIsSubmitting(true)
    setFeedback(null)
    const form = event.currentTarget
    const data = new FormData(form)
    try {
      const result = await apiRequest<{ message: string }>('/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: data.get('name'),
          email: data.get('email'),
          subject: 'Baja de cuenta',
          message: `Solicito la baja de mi cuenta y la supresión de mis datos personales.\nCorreo de la cuenta: ${String(data.get('email') ?? '')}`,
        }),
      })
      form.reset()
      setFeedback({ message: `Registramos tu solicitud de baja de cuenta. ${result.message}` })
    } catch (requestError) {
      setFeedback({ message: requestError instanceof Error ? requestError.message : 'No se pudo enviar la solicitud.', isError: true })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <h2>Darme de baja del newsletter</h2>
      <form className="contact-form legal-page__form" onSubmit={(event) => { void unsubscribe(event) }}>
        <label><span>Correo suscripto</span><input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
        <button className="button button--coral" type="submit" disabled={isSubmitting}>Darme de baja</button>
      </form>
      <h2>Dar de baja mi cuenta</h2>
      <p>Si tienes pedidos en curso los completamos primero; por obligaciones fiscales podemos conservar los datos de facturación el tiempo que exige la ley.</p>
      <form className="contact-form legal-page__form" onSubmit={(event) => { void requestAccountDeletion(event) }}>
        <label><span>Nombre y apellido</span><input name="name" required minLength={2} maxLength={80} autoComplete="name" /></label>
        <label><span>Correo de la cuenta</span><input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
        <button className="button button--coral" type="submit" disabled={isSubmitting}>Solicitar baja de cuenta</button>
      </form>
      {feedback && <p className={`contact-form__feedback${feedback.isError ? ' is-error' : ' is-sent'}`} role="status">{feedback.message}</p>}
      {store?.email && <p className="legal-page__small">También puedes escribirnos a {store.email}.</p>}
    </>
  )
}

function LegalPages({ page, store, onBack, onOpenPage, onOpenContact }: LegalPageProps) {
  const seller = store?.legalName || 'UnFocus'
  const sellerDetails = [store?.taxId && `CUIT ${store.taxId}`, store?.address].filter(Boolean).join(' · ')
  const contact = store?.email ? <a href={`mailto:${store.email}`}>{store.email}</a> : <button type="button" onClick={onOpenContact}>el formulario de contacto</button>

  const content: Record<LegalPageKey, ReactNode> = {
    terminos: (
      <>
        <h2>1. Quiénes somos</h2>
        <p>Este sitio es operado por {seller}{sellerDetails ? ` (${sellerDetails})` : ''}, en adelante «UnFocus». Al comprar aceptas estos términos.</p>
        <h2>2. Productos y precios</h2>
        <p>Los precios están expresados en pesos argentinos (ARS) e incluyen impuestos. La visualización en dólares es solo orientativa y usa una cotización de referencia: el cobro siempre se realiza en ARS. Las imágenes y descripciones buscan ser fieles; pueden existir pequeñas diferencias de color según tu pantalla.</p>
        <h2>3. Stock y confirmación del pedido</h2>
        <p>Al iniciar el pago reservamos las unidades de tu pedido. El pago se confirma cuando Mercado Pago lo acredita o, en una transferencia, cuando comprobamos su recepción. Si no se completa, el pedido queda pendiente y puedes retomarlo desde tu cuenta; tras varios intentos rechazados el pedido se cancela y el stock se libera.</p>
        <h2>4. Medios de pago</h2>
        <p>Puedes pagar mediante Mercado Pago o por transferencia bancaria cuando esté habilitada en el checkout. Las transferencias se confirman después de verificar su recepción. UnFocus no almacena datos de tarjetas bancarias.</p>
        <h2>5. Envíos y retiro</h2>
        <p>Enviamos a la dirección que indicas al comprar. El costo se informa antes de pagar. Los plazos dependen del transporte y de la zona; cuando despachamos tu pedido te enviamos el código de seguimiento por correo y en tu cuenta. Si está disponible, también puedes elegir retiro en persona sin costo.</p>
        <h2>6. Cambios, devoluciones y arrepentimiento</h2>
        <p>Consulta nuestra <button type="button" onClick={() => onOpenPage('cambios')}>política de cambios y devoluciones</button> y el <button type="button" onClick={() => onOpenPage('arrepentimiento')}>botón de arrepentimiento</button>.</p>
        <h2>7. Cuenta de usuario</h2>
        <p>Eres responsable de mantener la confidencialidad de tu contraseña y de la veracidad de los datos que cargues.</p>
        <h2>8. Defensa del consumidor</h2>
        <p>Rigen la Ley 24.240 de Defensa del Consumidor y normas complementarias. Podes presentar reclamos ante la autoridad de aplicación de tu jurisdicción. Para consultas, escríbenos a través de {contact}.</p>
        <h2>9. Tarjetas de regalo</h2>
        <p>El código digital se envía por correo cuando se confirma el pago. No tiene vencimiento y el saldo puede usarse total o parcialmente en el checkout; el importe restante puede pagarse con otro medio habilitado. Una tarjeta vinculada a una cuenta solo puede usarse desde esa cuenta. No se puede comprar otra tarjeta con su saldo. Ante pérdida del código o consultas sobre devoluciones, contáctanos a través de {contact}.</p>
      </>
    ),
    privacidad: (
      <>
        <h2>1. Responsable del tratamiento</h2>
        <p>{seller}{sellerDetails ? ` (${sellerDetails})` : ''} es responsable de la base de datos que contiene tus datos personales.</p>
        <h2>2. Qué datos recopilamos</h2>
        <p>Nombre, correo, teléfono, dirección de entrega, historial de pedidos, favoritos, reseñas, suscripciones, bolsas recuperables y mensajes que nos envías. No almacenamos datos de tu tarjeta bancaria: el pago lo procesa Mercado Pago.</p>
        <h2>3. Para qué los usamos</h2>
        <p>Para gestionar tu cuenta y tus pedidos, enviarte los productos, enviarte correos sobre el estado de tu compra, responder consultas y, solo si te suscribes, enviarte novedades.</p>
        <h2>4. Con quién los compartimos</h2>
        <p>Con Mercado Pago para procesar el pago, los servicios de transporte para entregar tu pedido y los proveedores de alojamiento y correo para operar la tienda y comunicarnos contigo. No vendemos tus datos.</p>
        <h2>5. Cookies</h2>
        <p>Usamos una cookie de sesión necesaria para mantener tu cuenta iniciada. No usamos cookies publicitarias.</p>
        <h2>6. Tus derechos</h2>
        <p>Puedes acceder, rectificar o suprimir tus datos escribiéndonos a través de {contact}. La Agencia de Acceso a la Información Pública, órgano de control de la Ley 25.326, tiene la atribución de atender denuncias y reclamos por incumplimiento de las normas de protección de datos personales.</p>
      </>
    ),
    cambios: (
      <>
        <h2>Cambios por talle o modelo</h2>
        <p>Puedes pedir un cambio dentro de los 30 días corridos desde que recibes tu pedido. La prenda debe estar sin uso, sin lavar y con sus etiquetas. Escríbenos a través de {contact} indicando tu número de pedido.</p>
        <h2>Prendas con falla</h2>
        <p>Los bienes nuevos no consumibles cuentan con una garantía legal de seis meses desde la entrega por defectos que afecten su funcionamiento o su correspondencia con lo ofrecido. Si necesitas hacerla valer, contáctanos; los gastos de traslado para ejecutar la garantía están a cargo del responsable.</p>
        <h2>Devolución del dinero</h2>
        <p>Cuando corresponde, coordinamos contigo el reembolso según el medio de pago utilizado.</p>
        <h2>Costos de envío en cambios</h2>
        <p>El costo de envío de un cambio por talle o preferencia está a cargo del cliente, salvo falla o error nuestro.</p>
        <h2>Derecho de arrepentimiento</h2>
        <p>Además, por ley tienes <strong>10 días corridos</strong> desde la entrega o la celebración del contrato, lo que ocurra último, para revocar tu compra sin dar motivos ni afrontar gastos. Puedes hacerlo desde el <button type="button" onClick={() => onOpenPage('arrepentimiento')}>botón de arrepentimiento</button>.</p>
      </>
    ),
    arrepentimiento: (
      <>
        <p>Según el artículo 34 de la Ley 24.240, puedes revocar tu compra dentro de los 10 días corridos contados desde que recibes el producto o desde que se celebra el contrato, lo que ocurra último. Esta revocación es gratuita: no debes dar motivos ni afrontar costos de devolución.</p>
        <p>Completa el formulario y conserva el código de solicitud. Te responderemos por correo para coordinar la devolución y el reembolso.</p>
        <RegretForm store={store} />
      </>
    ),
    faq: (
      <>
        <FaqList onOpenContact={onOpenContact} />
      </>
    ),
    defensa: (
      <>
        <h2>Tus derechos como consumidor</h2>
        <p>Rige la Ley 24.240 de Defensa del Consumidor. Tienes derecho a información clara y veraz, a un trato digno y equitativo, a la seguridad de los productos y a reclamar ante cualquier incumplimiento.</p>
        <h2>Dónde reclamar</h2>
        <p>Si tu reclamo no se resuelve con nosotros, puedes presentarlo ante la <a href="https://autogestion.produccion.gob.ar/consumidores" target="_blank" rel="noreferrer">Ventanilla Federal Única de Defensa del Consumidor</a> o la autoridad de aplicación de tu jurisdicción. Las consultas y reclamos a UnFocus se reciben a través de {contact}.</p>
        <h2>Datos del proveedor</h2>
        <p>{seller}{sellerDetails ? ` · ${sellerDetails}` : ''}</p>
        <h2>Arrepentimiento y baja</h2>
        <p>Puedes revocar tu compra dentro de los 10 días desde la entrega o la celebración del contrato, lo que ocurra último, desde el <button type="button" onClick={() => onOpenPage('arrepentimiento')}>botón de arrepentimiento</button>, y gestionar tus suscripciones desde el <button type="button" onClick={() => onOpenPage('baja')}>botón de baja</button>.</p>
      </>
    ),
    baja: (
      <>
        <p>Puedes cancelar tus suscripciones o tu cuenta cuando quieras, con el mismo canal en el que te registraste y sin costo.</p>
        <UnsubscribeForms store={store} />
      </>
    ),
  }

  return (
    <section className="legal-page" aria-labelledby="legal-title">
      <button className="contact-page__back" type="button" onClick={onBack}>← Volver a la tienda</button>
      <div className="legal-page__layout">
        <nav className="legal-page__nav" aria-label="Información legal">
          {legalPageKeys.map((key) => <button key={key} type="button" className={key === page ? 'is-active' : ''} aria-current={key === page ? 'page' : undefined} onClick={() => onOpenPage(key)}>{legalPageTitles[key]}</button>)}
        </nav>
        <article className="legal-page__body">
          <p className="eyebrow">{page === 'faq' ? 'UnFocus · Ayuda' : 'UnFocus · Información legal'}</p>
          <h1 id="legal-title">{legalPageTitles[page]}</h1>
          {content[page]}
        </article>
      </div>
    </section>
  )
}

export default LegalPages
