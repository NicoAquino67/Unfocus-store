import { useEffect, useState, type FormEvent } from 'react'
import { Gift } from 'lucide-react'
import { apiRequest } from './api'

type IssuedGiftCard = { id: number; code: string; initialArs: number; balanceArs: number; createdAt: string; orderReference: string | null }

function AdminGiftCards() {
  const [cards, setCards] = useState<IssuedGiftCard[]>([])
  const [amount, setAmount] = useState('50000')
  const [quantity, setQuantity] = useState('1')
  const [message, setMessage] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)

  useEffect(() => {
    apiRequest<{ giftCards: IssuedGiftCard[] }>('/api/admin/gift-cards').then((payload) => setCards(payload.giftCards)).catch(() => undefined)
  }, [])

  const generate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')
    setIsGenerating(true)
    try {
      const payload = await apiRequest<{ generated: IssuedGiftCard[]; giftCards: IssuedGiftCard[] }>('/api/admin/gift-cards', {
        method: 'POST',
        body: JSON.stringify({ amount: Number(amount), quantity: Number(quantity) }),
      })
      setCards(payload.giftCards)
      setMessage(`${payload.generated.length === 1 ? 'Código generado' : `${payload.generated.length} códigos generados`}: ${payload.generated.map((card) => card.code).join(', ')}`)
    } catch (requestError) {
      setMessage(requestError instanceof Error ? requestError.message : 'No se pudieron generar los códigos.')
    } finally {
      setIsGenerating(false)
    }
  }

  return (
    <section className="admin-settings-panel">
      <div className="admin-order-panel__header"><p className="eyebrow">Promociones</p><h3>Tarjetas de regalo emitidas</h3></div>
      <form onSubmit={(event) => { void generate(event) }}>
        <div className="admin-form-grid">
          <label className="admin-field"><span>Monto por tarjeta (ARS)</span><input required type="number" min="30000" max="1000000" step="1000" value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
          <label className="admin-field"><span>Cantidad de códigos</span><input required type="number" min="1" max="100" step="1" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
        </div>
        <div className="admin-editor__footer">
          <button className="button button--coral" type="submit" disabled={isGenerating}><Gift size={16} aria-hidden="true" /> {isGenerating ? 'Generando…' : 'Generar código de regalo'}</button>
        </div>
      </form>
      {message && <p className="admin-settings-panel__message" role="status">{message}</p>}
      {cards.length > 0 ? (
        <ul className="admin-newsletter-list">
          {cards.map((card) => (
            <li key={card.id} className="admin-newsletter-row">
              <div>
                <strong>{card.code}</strong>
                <span>Saldo ${card.balanceArs.toLocaleString('es-AR')} de ${card.initialArs.toLocaleString('es-AR')}{card.orderReference ? ` · pedido ${card.orderReference}` : ''} · {card.createdAt}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="admin-empty">Todavía no se emitió ninguna tarjeta.</p>}
    </section>
  )
}

export default AdminGiftCards