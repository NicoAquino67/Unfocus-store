import { useEffect, useState, type FormEvent, type MouseEvent } from 'react'
import { ArrowLeft, Check, ImagePlus, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import AdminCoupons from './AdminCoupons'
import AdminGiftCards from './AdminGiftCards'
import AdminShippingSettings, { type ShippingStatus } from './AdminShippingSettings'
import AdminProvinceRates from './AdminProvinceRates'
import { apiRequest, type AdminOrder, type AdminReport, type AdminSummary, type ContactMessage, type NewsletterSubscriber, type OrderStatus, type StoreSettings } from './api'
import { formatPrice, getSalePrice, hasDiscount, getProductFacets, getProductImage, garmentCuts, productAudiences, productGenders, productFacetTag, sizes, type GarmentCut, type Product, type ProductAudience, type ProductGender } from './catalog'
import './ProductAdmin.css'

type ProductDraft = {
  id: number | null
  slug: string
  name: string
  price: string
  garmentCostArs: string
  logisticsCostArs: string
  productionCostArs: string
  taxPercent: string
  profitPercent: string
  stockBySize: Record<string, number>
  composition: string
  cut: GarmentCut
  audience: ProductAudience
  gender: ProductGender
  discountType: 'none' | 'percent' | 'fixed'
  discountValue: string
  description: string
  designDescription: string
  images: string[]
  colors: { name: string; hex: string; imageSources: string[]; stockBySize?: Record<string, number> }[]
}

type ProductAdminProps = {
  products: Product[]
  onSave: (product: Product) => Promise<void>
  onDelete: (productId: number) => Promise<void>
  onSettingsSaved: () => Promise<void>
  onClose: () => void
}

const adminSections = [
  { id: 'overview', label: 'Resumen' },
  { id: 'products', label: 'Productos' },
  { id: 'inventory', label: 'Inventario sin estampar' },
  { id: 'orders', label: 'Pedidos' },
  { id: 'settings', label: 'Configuración' },
  { id: 'coupons', label: 'Cupones' },
  { id: 'gift-cards', label: 'Tarjetas de regalo' },
  { id: 'newsletter', label: 'Newsletter' },
  { id: 'messages', label: 'Mensajes' },
] as const

const shippingMissingLabels: Record<string, string> = {
  CORREO_SENDER_NAME: 'nombre del remitente',
  CORREO_SENDER_STREET: 'calle del remitente',
  CORREO_SENDER_STREET_NUMBER: 'número de calle',
  CORREO_SENDER_CITY: 'localidad del remitente',
  CORREO_SENDER_PROVINCE_CODE: 'código de provincia',
  CORREO_SENDER_ZIP_CODE: 'código postal del remitente',
}
const describeShippingMissing = (missing: string[]) => missing.map((name) => shippingMissingLabels[name] ?? `${name} (servidor)`).join(', ')

const minProductImages = 3
const maxProductImages = 10
const priceRoundingStep = 1000

const calculateSuggestedPrice = (draft: ProductDraft) => {
  const totalCost = Number(draft.garmentCostArs) + Number(draft.logisticsCostArs) + Number(draft.productionCostArs)
  const taxRate = Number(draft.taxPercent)
  const profitRate = Number(draft.profitPercent)
  if (totalCost <= 0 || !Number.isFinite(taxRate) || taxRate < 0 || taxRate >= 100 || !Number.isFinite(profitRate) || profitRate < 0) return 0
  const beforeRounding = totalCost * (1 + profitRate / 100) / (1 - taxRate / 100)
  return Math.ceil(beforeRounding / priceRoundingStep) * priceRoundingStep
}

const emptyDraft = (): ProductDraft => ({
  id: null,
  slug: '',
  name: '',
  price: '',
  garmentCostArs: '0',
  logisticsCostArs: '0',
  productionCostArs: '0',
  taxPercent: '0',
  profitPercent: '0',
  stockBySize: Object.fromEntries(sizes.map((size) => [size, 0])),
  composition: '',
  cut: 'Regular fit',
  audience: 'Adultos',
  gender: 'Unisex',
  discountType: 'none',
  discountValue: '',
  description: '',
  designDescription: '',
  images: [],
  colors: [],
})

const productToDraft = (product: Product): ProductDraft => {
  const facets = getProductFacets(product.features)
  const images = product.gallery?.length ? product.gallery.map((view) => view.src) : [getProductImage(product, 0), getProductImage(product, 1)]
  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    price: String(product.price),
    garmentCostArs: String(product.garmentCostArs ?? 0),
    logisticsCostArs: String(product.logisticsCostArs ?? 0),
    productionCostArs: String(product.productionCostArs ?? 0),
    taxPercent: String(product.taxPercent ?? 0),
    profitPercent: String(product.profitPercent ?? 0),
    stockBySize: Object.fromEntries(sizes.map((size) => [size, Number(product.stockBySize?.[size] ?? 0)])),
    composition: product.composition,
    cut: facets.cut,
    audience: facets.audience,
    gender: facets.gender,
    discountType: product.discountType ?? 'none',
    discountValue: product.discountValue ? String(product.discountValue) : '',
    description: product.description,
    designDescription: product.designDescription,
    images,
    colors: (product.colors ?? []).map((color) => ({
      name: color.name,
      hex: color.hex,
      imageSources: color.imageIndexes.map((index) => images[index]).filter((image): image is string => Boolean(image)),
      ...(color.stockBySize ? { stockBySize: color.stockBySize } : {}),
    })),
  }
}

const optimizeImage = async (file: File) => {
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('No se pudo leer la imagen.'))
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'))
    reader.readAsDataURL(file)
  })
  const image = new Image()
  image.src = source
  await image.decode()

  const scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se pudo procesar la imagen.')
  context.fillStyle = '#eef1ef'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/webp', 0.82)
}

const createSlug = (value: string) =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function ProductAdmin({ products, onSave, onDelete, onSettingsSaved, onClose }: ProductAdminProps) {
  const [activeSection, setActiveSection] = useState<(typeof adminSections)[number]['id']>('products')
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState<ProductDraft | null>(null)
  const [adminProducts, setAdminProducts] = useState<Product[]>([])
  const [adminProductsLoaded, setAdminProductsLoaded] = useState(false)
  const [pendingDeleteId, setPendingDeleteId] = useState<number | null>(null)
  const [processingImage, setProcessingImage] = useState(false)
  const [formError, setFormError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [summary, setSummary] = useState<AdminSummary | null>(null)
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [newsletterSubscribers, setNewsletterSubscribers] = useState<NewsletterSubscriber[]>([])
  const [pendingNewsletterDeleteId, setPendingNewsletterDeleteId] = useState<number | null>(null)
  const [contactMessages, setContactMessages] = useState<ContactMessage[]>([])
  const [settings, setSettings] = useState<StoreSettings | null>(null)
  const [settingsMessage, setSettingsMessage] = useState('')
  const [trackingDrafts, setTrackingDrafts] = useState<Record<number, { carrier: string; trackingCode: string; trackingUrl: string }>>({})
  const [correoStatus, setCorreoStatus] = useState<ShippingStatus | null>(null)
  const [correoBusyId, setCorreoBusyId] = useState<number | null>(null)
  const [reportDays, setReportDays] = useState(30)
  const [report, setReport] = useState<AdminReport | null>(null)
  const [inventoryRows, setInventoryRows] = useState<Record<number, Record<string, Record<string, number>>>>({})
  const [inventoryMessage, setInventoryMessage] = useState('')
  const [savingInventoryId, setSavingInventoryId] = useState<number | null>(null)

  useEffect(() => {
    let isCurrent = true
    apiRequest<{ products: Product[] }>('/api/admin/products')
      .then(({ products: adminProductList }) => {
        if (!isCurrent) return
        setAdminProducts(adminProductList)
        setAdminProductsLoaded(true)
      })
      .catch((requestError) => { if (isCurrent) setFormError(requestError instanceof Error ? requestError.message : 'No se pudieron cargar los costos de los productos.') })
    return () => { isCurrent = false }
  }, [])

  useEffect(() => {
    let isCurrent = true
    apiRequest<AdminReport>(`/api/admin/reports?days=${reportDays}`)
      .then((result) => { if (isCurrent) setReport(result) })
      .catch(() => undefined)
    return () => { isCurrent = false }
  }, [reportDays])

  useEffect(() => {
    let isCurrent = true
    apiRequest<{ configured: boolean; missing: string[]; environment: string }>('/api/admin/correo-argentino/status')
      .then((status) => { if (isCurrent) setCorreoStatus(status) })
      .catch(() => undefined)
    return () => { isCurrent = false }
  }, [])

  useEffect(() => {
    let isCurrent = true
    Promise.all([
      apiRequest<AdminSummary>('/api/admin/summary'),
      apiRequest<{ orders: AdminOrder[] }>('/api/admin/orders'),
      apiRequest<{ subscribers: NewsletterSubscriber[] }>('/api/admin/newsletter'),
      apiRequest<{ messages: ContactMessage[] }>('/api/admin/contact-messages'),
      apiRequest<{ settings: StoreSettings }>('/api/admin/settings'),
    ])
      .then(([adminSummary, orderPayload, newsletterPayload, contactPayload, settingsPayload]) => {
        if (!isCurrent) return
        setSettings(settingsPayload.settings)
        setSummary(adminSummary)
        setOrders(orderPayload.orders)
        setNewsletterSubscribers(newsletterPayload.subscribers)
        setContactMessages(contactPayload.messages)
      })
      .catch(() => undefined)
    return () => { isCurrent = false }
  }, [])

  const filteredProducts = products.filter((product) =>
    `${product.name} ${product.description}`.toLocaleLowerCase('es').includes(query.toLocaleLowerCase('es').trim()),
  )
  const inventoryValue = products.reduce((total, product) => total + getSalePrice(product), 0)

  const inventoryProducts = adminProductsLoaded ? adminProducts.filter((product) => !product.isGiftCard) : products.filter((product) => !product.isGiftCard)
  const inventoryStock = (product: Product, color: string) => {
    const saved = inventoryRows[product.id]?.[color]
    if (saved) return saved
    if (color !== 'Sin color especificado') {
      const detailed = product.colors?.find((entry) => entry.name === color)?.stockBySize
      if (detailed) return detailed
    }
    return Object.fromEntries(sizes.map((size) => [size, Number(product.stockBySize?.[size] ?? 0)]))
  }
  const updateInventoryStock = (productId: number, color: string, size: string, quantity: number) => {
    const product = inventoryProducts.find((entry) => entry.id === productId)
    const existingStock = product ? inventoryStock(product, color) : {}
    setInventoryRows((current) => ({
      ...current,
      [productId]: {
        ...(current[productId] ?? {}),
        [color]: {
          ...(current[productId]?.[color] ?? existingStock),
          [size]: Math.max(0, quantity),
        },
      },
    }))
    setInventoryMessage('')
  }
  const saveInventory = async (product: Product) => {
    const colors = product.colors?.length ? product.colors.map((entry) => entry.name) : ['Sin color especificado']
    setSavingInventoryId(product.id)
    try {
      const { product: updated } = await apiRequest<{ product: Product }>(`/api/admin/inventory/${product.id}`, {
        method: 'PUT',
        body: JSON.stringify({ rows: colors.map((color) => ({ color, stockBySize: inventoryStock(product, color) })) }),
      })
      setAdminProducts((current) => current.map((entry) => entry.id === updated.id ? updated : entry))
      setInventoryRows((current) => { const next = { ...current }; delete next[product.id]; return next })
      setInventoryMessage(`Inventario de ${updated.name} guardado.`)
    } catch (requestError) {
      setInventoryMessage(requestError instanceof Error ? requestError.message : 'No se pudo guardar el inventario.')
    } finally {
      setSavingInventoryId(null)
    }
  }

  const updatePricingField = (field: 'garmentCostArs' | 'logisticsCostArs' | 'productionCostArs' | 'taxPercent' | 'profitPercent', value: string) => {
    setDraft((current) => {
      if (!current) return current
      const updated = { ...current, [field]: value }
      const suggestedPrice = calculateSuggestedPrice(updated)
      return suggestedPrice > 0 ? { ...updated, price: String(suggestedPrice) } : updated
    })
  }

  const handleImages = async (files: File[], replaceIndex?: number) => {
    if (!files.length) return
    setFormError('')
    setProcessingImage(true)
    try {
      const optimized: string[] = []
      for (const file of files) optimized.push(await optimizeImage(file))
      setDraft((current) => {
        if (!current) return current
        if (replaceIndex !== undefined) {
          const previousImage = current.images[replaceIndex]
          return {
            ...current,
            images: current.images.map((image, index) => index === replaceIndex ? optimized[0] : image),
            colors: current.colors.map((color) => ({
              ...color,
              imageSources: color.imageSources.map((image) => image === previousImage ? optimized[0] : image),
            })),
          }
        }
        return { ...current, images: [...current.images, ...optimized].slice(0, maxProductImages) }
      })
    } catch {
      setFormError('No se pudo procesar esa imagen. Prueba con otro archivo. El formato recomendado es JPG o PNG.')
    } finally {
      setProcessingImage(false)
    }
  }

  const sampleColor = (event: MouseEvent<HTMLButtonElement>, colorIndex: number, imageSource: string) => {
    const image = event.currentTarget.querySelector('img')
    if (!image || !image.naturalWidth || !image.naturalHeight) {
      setFormError('No se pudo leer la foto para tomar la muestra de color.')
      return
    }
    const bounds = image.getBoundingClientRect()
    const scale = Math.min(bounds.width / image.naturalWidth, bounds.height / image.naturalHeight)
    const offsetX = (bounds.width - image.naturalWidth * scale) / 2
    const offsetY = (bounds.height - image.naturalHeight * scale) / 2
    const x = Math.floor((event.clientX - bounds.left - offsetX) / scale)
    const y = Math.floor((event.clientY - bounds.top - offsetY) / scale)
    if (x < 0 || y < 0 || x >= image.naturalWidth || y >= image.naturalHeight) {
      setFormError('Haz clic sobre la prenda, no sobre el fondo de la foto, para tomar la muestra.')
      return
    }
    try {
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('No se pudo procesar la muestra de color.')
      context.drawImage(image, 0, 0)
      const [red, green, blue] = context.getImageData(x, y, 1, 1).data
      const hex = `#${[red, green, blue].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
      setDraft((current) => current ? {
        ...current,
        colors: current.colors.map((color, index) => index === colorIndex
          ? { ...color, hex, imageSources: color.imageSources.includes(imageSource) ? color.imageSources : [...color.imageSources, imageSource] }
          : color),
      } : current)
      setFormError('')
    } catch {
      setFormError('No se pudo tomar la muestra de esa foto. Vuelve a subirla e inténtalo otra vez.')
    }
  }

  const saveDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!draft) return
    const name = draft.name.trim()
    const composition = draft.composition.trim()
    const baseSlug = createSlug(name)
    const hasSlugConflict = products.some((product) => product.id !== draft.id && product.slug === baseSlug)
    const existingProduct = products.find((product) => product.id === draft.id)
    const stockBySize = Object.fromEntries(
      sizes
        .map((size) => [size, Number(draft.stockBySize[size] ?? 0)] as const)
        .filter(([, value]) => Number.isInteger(value) && value >= 0),
    )
    if (draft.images.length < minProductImages) {
      setFormError(`Sube al menos ${minProductImages} imágenes (máximo ${maxProductImages}).`)
      return
    }
    const configuredColors = draft.colors.filter((color) => color.name.trim() || color.imageSources.length || color.hex !== '#ffffff')
    if (configuredColors.some((color) => !color.name.trim() || !color.imageSources.length)) {
      setFormError('Completa el nombre y selecciona al menos una foto para cada color, o quita el color incompleto.')
      return
    }
    const product: Product = {
      id: draft.id ?? Math.max(0, ...products.map((item) => item.id)) + 1,
      slug: existingProduct?.slug ?? (hasSlugConflict ? `${baseSlug}-${Date.now().toString(36)}` : baseSlug),
      name,
      category: existingProduct?.category ?? 'Camisetas',
      price: Number(draft.price),
      garmentCostArs: Number(draft.garmentCostArs),
      logisticsCostArs: Number(draft.logisticsCostArs),
      productionCostArs: Number(draft.productionCostArs),
      taxPercent: Number(draft.taxPercent),
      profitPercent: Number(draft.profitPercent),
      discountType: draft.discountType,
      discountValue: draft.discountType === 'none' ? 0 : Number(draft.discountValue),
      alt: `Camiseta UnFocus ${name}`,
      features: [
        ...(composition ? [composition] : []),
        productFacetTag('cut', draft.cut),
        productFacetTag('audience', draft.audience),
        productFacetTag('gender', draft.gender),
      ],
      composition,
      description: draft.description.trim(),
      designDescription: draft.designDescription.trim(),
      stockBySize,
      gallery: draft.images.map((src, index) => ({
        src,
        alt: `${index === 0 ? 'Frente' : index === 1 ? 'Espalda' : 'Vista ' + (index + 1)} de la camiseta ${name}`,
        label: index === 0 ? 'Frente' : index === 1 ? 'Espalda' : `Vista ${index + 1}`,
      })),
      colors: configuredColors.map((color) => ({
        name: color.name.trim(),
        hex: color.hex,
        imageIndexes: color.imageSources
          .map((image) => draft.images.indexOf(image))
          .filter((index) => index >= 0),
        ...(color.stockBySize ? { stockBySize: color.stockBySize } : {}),
      })),
      badge: draft.discountType === 'none' ? '' : 'PROMO',
    }
    setIsSaving(true)
    try {
      await onSave(product)
      setAdminProducts((current) => current.some((item) => item.id === product.id)
        ? current.map((item) => item.id === product.id ? product : item)
        : [...current, product])
      setDraft(null)
      setFormError('')
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'No se pudo guardar el producto.')
    } finally {
      setIsSaving(false)
    }
  }

  const confirmDelete = async (productId: number) => {
    setFormError('')
    try {
      await onDelete(productId)
      setAdminProducts((current) => current.filter((product) => product.id !== productId))
      setPendingDeleteId(null)
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'No se pudo eliminar el producto.')
    }
  }

  const deleteNewsletterSubscriber = async (subscriberId: number) => {
    try {
      await apiRequest<{ ok: true }>(`/api/admin/newsletter/${subscriberId}`, { method: 'DELETE' })
      setNewsletterSubscribers((current) => current.filter((subscriber) => subscriber.id !== subscriberId))
      setPendingNewsletterDeleteId(null)
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'No se pudo dar de baja al suscriptor.')
    }
  }

  const markContactMessageRead = async (messageId: number) => {
    try {
      await apiRequest<{ ok: true }>(`/api/admin/contact-messages/${messageId}/read`, { method: 'PATCH' })
      setContactMessages((current) => current.map((message) => message.id === messageId ? { ...message, isRead: true } : message))
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'No se pudo actualizar el mensaje.')
    }
  }

  const setOrderStatus = async (orderId: number, status: OrderStatus) => {
    const tracking = trackingDrafts[orderId]
    try {
      await apiRequest<{ ok: true; status: string }>(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, ...(status === 'shipped' && tracking ? tracking : {}) }),
      })
      setOrders((current) => current.map((order) => order.id === orderId ? { ...order, status, ...(status === 'shipped' && tracking ? { carrier: tracking.carrier, trackingCode: tracking.trackingCode, trackingUrl: tracking.trackingUrl } : {}) } : order))
      setFormError('')
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'No se pudo actualizar el estado del pedido.')
    }
  }

  const createCorreoShipment = async (orderId: number) => {
    setCorreoBusyId(orderId)
    try {
      const result = await apiRequest<{ carrier: string; trackingCode: string; trackingUrl: string }>(`/api/admin/orders/${orderId}/correo-argentino`, { method: 'POST' })
      setOrders((current) => current.map((order) => order.id === orderId ? { ...order, ...result, correoArgentino: true } : order))
      setTrackingDrafts((current) => ({ ...current, [orderId]: result }))
      setFormError('')
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'No se pudo generar el envío.')
    } finally {
      setCorreoBusyId(null)
    }
  }

  const cancelCorreoShipment = async (orderId: number) => {
    setCorreoBusyId(orderId)
    try {
      await apiRequest<{ ok: true }>(`/api/admin/orders/${orderId}/correo-argentino/cancel`, { method: 'POST' })
      setOrders((current) => current.map((order) => order.id === orderId ? { ...order, correoArgentino: false, carrier: '', trackingCode: '', trackingUrl: '' } : order))
      setTrackingDrafts((current) => ({ ...current, [orderId]: { carrier: '', trackingCode: '', trackingUrl: '' } }))
      setFormError('')
    } catch (requestError) {
      setFormError(requestError instanceof Error ? requestError.message : 'No se pudo cancelar el envío.')
    } finally {
      setCorreoBusyId(null)
    }
  }

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!settings) return
    setSettingsMessage('')
    let result: { settings: StoreSettings }
    try {
      result = await apiRequest<{ settings: StoreSettings }>('/api/admin/settings', { method: 'PUT', body: JSON.stringify(settings) })
    } catch (requestError) {
      setSettingsMessage(requestError instanceof Error ? requestError.message : 'No se pudo guardar la configuración.')
      return
    }
    setSettings(result.settings)
    try {
      await onSettingsSaved()
      setSettingsMessage('Configuración guardada.')
    } catch {
      setSettingsMessage('Configuración guardada, pero no se pudo actualizar la información de la tienda. Recarga la página.')
    }
  }

  const updateTracking = (orderId: number, field: 'carrier' | 'trackingCode' | 'trackingUrl', value: string) => setTrackingDrafts((current) => ({ ...current, [orderId]: { ...(current[orderId] ?? { carrier: '', trackingCode: '', trackingUrl: '' }), [field]: value } }))

  const updateSetting = (key: keyof StoreSettings, value: string) => setSettings((current) => current ? { ...current, [key]: typeof current[key] === 'number' ? Number(value) : value } : current)

  const orderStatusLabel = (status: string) => ({
    pending_payment: 'Pendiente',
    paid: 'Pagado',
    shipped: 'Enviado',
    delivered: 'Entregado',
    cancelled: 'Cancelado',
  }[status] ?? status)

  return (
    <section className="admin-panel" aria-labelledby="admin-title">
      <header className="admin-panel__heading">
        <div>
          <p className="eyebrow">UnFocus Mall · Administración</p>
          <h1 id="admin-title">Administración</h1>
          <p>Gestiona tu tienda desde un solo lugar.</p>
        </div>
        <button className="admin-back-button" type="button" onClick={onClose}><ArrowLeft size={16} aria-hidden="true" /> Volver a la tienda</button>
      </header>

      <nav className="dashboard-navigation" aria-label="Secciones de administración">
        {adminSections.map((section) => (
          <button key={section.id} type="button" className={activeSection === section.id ? 'is-active' : ''} aria-pressed={activeSection === section.id} aria-controls={`admin-section-${section.id}`} onClick={() => setActiveSection(section.id)}>
            {section.label}
          </button>
        ))}
      </nav>

      <div id="admin-section-overview" hidden={activeSection !== 'overview'}>
      <div className="admin-stats" aria-label="Resumen del catálogo">
        <div><span>Productos publicados</span><strong>{summary?.products ?? products.length}</strong></div>
        <div><span>Pedidos totales</span><strong>{summary?.orders ?? 0}</strong></div>
        <div><span>Ingresos pagados</span><strong>{formatPrice(summary?.totalRevenue ?? 0)}</strong></div>
      </div>

        <section className="admin-summary-grid" aria-label="Panel de pedidos">
          <div className="admin-card"><span>Pendientes</span><strong>{summary?.pending ?? 0}</strong></div>
          <div className="admin-card"><span>Pagados</span><strong>{summary?.paid ?? 0}</strong></div>
          <div className="admin-card"><span>Inventario</span><strong>{formatPrice(inventoryValue)}</strong></div>
        </section>

      {report && (
        <section className="admin-reports" aria-labelledby="reports-title">
          <div className="admin-reports__heading">
            <h2 id="reports-title">Reportes</h2>
            <label>Período <select value={reportDays} onChange={(event) => setReportDays(Number(event.target.value))}><option value={7}>7 días</option><option value={30}>30 días</option><option value={90}>90 días</option></select></label>
          </div>
          <div className="admin-summary-grid">
            <div className="admin-card"><span>Pedidos pagados</span><strong>{report.orders}</strong></div>
            <div className="admin-card"><span>Ingresos</span><strong>{formatPrice(report.revenue)}</strong></div>
            <div className="admin-card"><span>Ticket promedio</span><strong>{formatPrice(report.averageOrder)}</strong></div>
          </div>
          <div className="admin-reports__tables">
            <div>
              <h3>Más vendidos</h3>
              {report.topProducts.length === 0 ? <p>Sin ventas en el período.</p> : <ul>{report.topProducts.map((item) => <li key={item.name}><span>{item.name}</span><strong>{item.units} u. · {formatPrice(item.revenue)}</strong></li>)}</ul>}
            </div>
            <div>
              <h3>Stock bajo (≤ {report.lowStockThreshold} u.)</h3>
              {report.lowStock.length === 0 ? <p>Todo el stock está por encima del mínimo.</p> : <ul>{report.lowStock.map((item) => <li key={`${item.productId}-${item.size}`}><span>{item.name} · talle {item.size}</span><strong>{item.stock === 0 ? 'Agotado' : `${item.stock} u.`}</strong></li>)}</ul>}
            </div>
            <div>
              <h3>Ventas por día</h3>
              {report.daily.length === 0 ? <p>Sin ventas en el período.</p> : <ul>{report.daily.map((item) => <li key={item.day}><span>{item.day}</span><strong>{item.orders} ped. · {formatPrice(item.revenue)}</strong></li>)}</ul>}
            </div>
          </div>
        </section>
      )}
      </div>

      {formError && !draft && <p className="admin-form-error" role="alert">{formError}</p>}

      <div id="admin-section-products" hidden={activeSection !== 'products'}>
      {draft ? (
        <form className="admin-editor" onSubmit={saveDraft}>
          <div className="admin-editor__heading"><div><p className="eyebrow">Catálogo</p><h2>{draft.id === null ? 'Añadir producto' : 'Editar producto'}</h2></div><button className="admin-icon-button" type="button" onClick={() => { setDraft(null); setFormError('') }} aria-label="Cerrar editor" title="Cerrar editor"><X size={18} /></button></div>

          <div className="admin-form-grid">
            <label className="admin-field"><span>Nombre del producto</span><input autoFocus required maxLength={80} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Ej. Mind Unfiltered" /></label>
            <label className="admin-field"><span>Precio final (ARS) · editable</span><input required type="number" min="1" step="1" value={draft.price} onChange={(event) => setDraft({ ...draft, price: event.target.value })} placeholder="Se calcula con los costos" /></label>
            <div className="admin-cost-panel admin-field--wide">
              <h3>Costos y precio sugerido</h3>
              <div className="admin-cost-grid">
                <label className="admin-field"><span>Remera (ARS)</span><input type="number" min="0" step="1" value={draft.garmentCostArs} onChange={(event) => updatePricingField('garmentCostArs', event.target.value)} /></label>
                <label className="admin-field"><span>Logística (ARS)</span><input type="number" min="0" step="1" value={draft.logisticsCostArs} onChange={(event) => updatePricingField('logisticsCostArs', event.target.value)} /></label>
                <label className="admin-field"><span>Producción (ARS)</span><input type="number" min="0" step="1" value={draft.productionCostArs} onChange={(event) => updatePricingField('productionCostArs', event.target.value)} /></label>
                <label className="admin-field"><span>Impuestos y cargos sobre venta (%)</span><input type="number" min="0" max="99.99" step="0.01" value={draft.taxPercent} onChange={(event) => updatePricingField('taxPercent', event.target.value)} /></label>
                <label className="admin-field"><span>Ganancia sobre costo (%)</span><input type="number" min="0" max="1000" step="0.1" value={draft.profitPercent} onChange={(event) => updatePricingField('profitPercent', event.target.value)} /></label>
              </div>
              <p className="admin-cost-panel__note">El monotributo nacional es una cuota fija, no un porcentaje por producto. Ingresos Brutos y cargos locales dependen de tu jurisdicción; ingresá aquí la tasa efectiva que corresponda. <a href="https://www.arca.gob.ar/monotributo/ayuda/que-es.asp" target="_blank" rel="noreferrer">Información oficial de ARCA</a>.</p>
              <p className="admin-cost-panel__summary" aria-live="polite">
                Costos totales: <strong>{formatPrice(Number(draft.garmentCostArs) + Number(draft.logisticsCostArs) + Number(draft.productionCostArs))}</strong>
                {' · '}Precio sugerido: <strong>{calculateSuggestedPrice(draft) > 0 ? formatPrice(calculateSuggestedPrice(draft)) : 'Completa los costos'}</strong>
                {' · '}Redondeado hacia arriba al próximo {formatPrice(priceRoundingStep)}.
                {' '}La sugerencia se actualiza al cambiar los costos o porcentajes; el precio final se puede ajustar manualmente.
              </p>
            </div>
            <label className="admin-field"><span>Composición</span><input required maxLength={100} value={draft.composition} onChange={(event) => setDraft({ ...draft, composition: event.target.value })} placeholder="100% algodón" /></label>
            <label className="admin-field"><span>Corte y calce</span><select value={draft.cut} onChange={(event) => setDraft({ ...draft, cut: event.target.value as GarmentCut })}>{garmentCuts.map((cut) => <option key={cut} value={cut}>{cut}</option>)}</select></label>
            <label className="admin-field"><span>Público por edad</span><select value={draft.audience} onChange={(event) => setDraft({ ...draft, audience: event.target.value as ProductAudience })}>{productAudiences.map((audience) => <option key={audience} value={audience}>{audience}</option>)}</select></label>
            <label className="admin-field"><span>Género</span><select value={draft.gender} onChange={(event) => setDraft({ ...draft, gender: event.target.value as ProductGender })}>{productGenders.map((gender) => <option key={gender} value={gender}>{gender}</option>)}</select></label>
            <label className="admin-field"><span>Descuento promocional</span><select value={draft.discountType} onChange={(event) => setDraft({ ...draft, discountType: event.target.value as ProductDraft['discountType'], discountValue: '' })}><option value="none">Sin descuento</option><option value="percent">Porcentaje (%)</option><option value="fixed">Monto fijo (ARS)</option></select></label>
            {draft.discountType !== 'none' && (() => {
              const price = Number(draft.price)
              const value = Number(draft.discountValue)
              const preview = draft.discountType === 'percent' ? Math.round(price * (100 - value) / 100) : price - value
              return (
                <label className="admin-field"><span>{draft.discountType === 'percent' ? 'Descuento (%)' : 'Descuento (ARS)'}</span>
                  <input required type="number" min="1" max={draft.discountType === 'percent' ? 90 : Math.max(1, price - 1)} step="1" value={draft.discountValue} onChange={(event) => setDraft({ ...draft, discountValue: event.target.value })} aria-describedby="discount-preview" />
                  <small id="discount-preview" className="admin-field__hint">{price > 0 && value > 0 && preview > 0 ? `Precio final: ${formatPrice(preview)} (el precio original se conserva).` : 'Indica un descuento válido.'}</small>
                </label>
              )
            })()}
            <div className="admin-field"><span>Stock por talla</span><div className="admin-size-stock-grid">{sizes.map((size) => (
              <label key={size} className="admin-size-stock-item"><span>{size}</span><input type="number" min="0" step="1" value={draft.stockBySize[size] ?? 0} onChange={(event) => setDraft((current) => current ? { ...current, stockBySize: { ...current.stockBySize, [size]: Number(event.target.value) } } : current)} /></label>
            ))}</div></div>
            <label className="admin-field admin-field--wide"><span>Descripción</span><textarea required rows={3} maxLength={500} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Describe la prenda con claridad." /></label>
            <label className="admin-field admin-field--wide"><span>Sobre el diseño</span><textarea required rows={3} maxLength={500} value={draft.designDescription} onChange={(event) => setDraft({ ...draft, designDescription: event.target.value })} placeholder="Cuenta qué representa el diseño." /></label>
          </div>

          <fieldset className="admin-gallery">
            <legend>Imágenes del producto ({draft.images.length}/{maxProductImages}, mínimo {minProductImages})</legend>
            <p className="admin-gallery__help">La primera es el frente y la segunda la espalda. Usa imágenes de 1200 × 1500 px (4:5), con la prenda centrada y margen alrededor; se optimizan al subirlas.</p>
            <ul className="admin-gallery__list">
              {draft.images.map((image, index) => {
                const label = index === 0 ? 'Frente' : index === 1 ? 'Espalda' : `Imagen ${index + 1}`
                return (
                  <li className="admin-gallery__item" key={`${index}-${image.slice(-24)}`}>
                    <img src={image} alt={`Vista previa: ${label}`} width="112" height="128" />
                    <span className="admin-gallery__name">{label}</span>
                    <span className="admin-gallery__actions">
                      <label className="admin-gallery__button"><ImagePlus size={15} aria-hidden="true" /><span className="visually-hidden">Cambiar {label}</span><input className="visually-hidden" type="file" accept="image/*" disabled={processingImage} onChange={(event) => { void handleImages(Array.from(event.currentTarget.files ?? []), index); event.currentTarget.value = '' }} /></label>
                      <button className="admin-gallery__button" type="button" onClick={() => setDraft({
                        ...draft,
                        images: draft.images.filter((_, imageIndex) => imageIndex !== index),
                        colors: draft.colors.map((color) => ({ ...color, imageSources: color.imageSources.filter((source) => source !== image) })),
                      })}><Trash2 size={15} aria-hidden="true" /><span className="visually-hidden">Quitar {label}</span></button>
                    </span>
                  </li>
                )
              })}
              {draft.images.length < maxProductImages && (
                <li className="admin-gallery__item admin-gallery__item--add">
                  <label className="admin-gallery__add"><ImagePlus size={26} strokeWidth={1.5} aria-hidden="true" /><span>{processingImage ? 'Procesando…' : 'Subir imágenes'}</span><input className="visually-hidden" type="file" accept="image/*" multiple disabled={processingImage} onChange={(event) => { void handleImages(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = '' }} /></label>
                </li>
              )}
            </ul>
          </fieldset>

          <fieldset className="admin-colors">
            <legend>Colores disponibles</legend>
            <p className="admin-gallery__help">Agrega cada color, selecciona las fotos que le corresponden y haz clic sobre la prenda en una foto para tomar su muestra.</p>
            {draft.colors.map((color, colorIndex) => (
              <section className="admin-color" key={colorIndex} aria-label={`Color ${colorIndex + 1}`}>
                <div className="admin-color__heading">
                  <label className="admin-field"><span>Nombre del color</span><input required={Boolean(color.name || color.imageSources.length || color.hex !== '#ffffff')} maxLength={32} value={color.name} onChange={(event) => setDraft((current) => current ? {
                    ...current,
                    colors: current.colors.map((entry, index) => index === colorIndex ? { ...entry, name: event.target.value } : entry),
                  } : current)} placeholder="Ej. Negro" /></label>
                  <span className="admin-color__sample" style={{ backgroundColor: color.hex }} aria-label={`Muestra ${color.hex}`} />
                  <button className="admin-gallery__button" type="button" onClick={() => setDraft((current) => current ? { ...current, colors: current.colors.filter((_, index) => index !== colorIndex) } : current)} aria-label={`Quitar color ${color.name || colorIndex + 1}`} title="Quitar color"><Trash2 size={15} /></button>
                </div>
                <div className="admin-color__images">
                  {draft.images.map((image, imageIndex) => (
                    <div className="admin-color__image" key={`${imageIndex}-${image.slice(-24)}`}>
                      <button type="button" className="admin-color__sample-image" onClick={(event) => sampleColor(event, colorIndex, image)} title="Haz clic sobre la prenda para elegirla y tomar una muestra">
                        <img src={image} alt={`Tomar muestra desde imagen ${imageIndex + 1}`} width="112" height="128" />
                      </button>
                      <label><input type="checkbox" checked={color.imageSources.includes(image)} onChange={(event) => setDraft((current) => current ? {
                        ...current,
                        colors: current.colors.map((entry, index) => index === colorIndex ? {
                          ...entry,
                          imageSources: event.target.checked
                            ? [...entry.imageSources, image]
                            : entry.imageSources.filter((source) => source !== image),
                        } : entry),
                      } : current)} /> Usar foto {imageIndex + 1}</label>
                    </div>
                  ))}
                </div>
              </section>
            ))}
            {draft.colors.length < 12 && <button className="admin-cancel-button" type="button" onClick={() => setDraft((current) => current ? { ...current, colors: [...current.colors, { name: '', hex: '#ffffff', imageSources: [] }] } : current)}><Plus size={15} aria-hidden="true" /> Añadir color</button>}
          </fieldset>

          {formError && <p className="admin-form-error" role="alert">{formError}</p>}
          <div className="admin-editor__footer"><button className="admin-cancel-button" type="button" onClick={() => { setDraft(null); setFormError('') }}>Cancelar</button><button className="button button--coral" type="submit" disabled={processingImage || isSaving}><Check size={16} aria-hidden="true" /> {isSaving ? 'Guardando…' : 'Guardar producto'}</button></div>
        </form>
      ) : (
        <section className="admin-inventory" aria-labelledby="inventory-title">
          <div className="admin-inventory__toolbar"><div><p className="eyebrow">Catálogo actual</p><h2 id="inventory-title">Inventario <span>({products.length})</span></h2></div><div className="admin-inventory__actions"><label className="admin-search"><Search size={16} aria-hidden="true" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar productos" aria-label="Buscar productos" /></label><button className="button button--coral" type="button" onClick={() => setDraft(emptyDraft())}><Plus size={16} aria-hidden="true" /> Añadir producto</button></div></div>
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th scope="col">Producto</th><th scope="col">Composición</th><th scope="col">Precio</th><th scope="col">Acciones</th></tr></thead><tbody>
            {filteredProducts.map((product) => (
              <tr key={product.id}>
                <td><div className="admin-product-cell"><img src={getProductImage(product)} alt="" width="55" height="64" /><div><strong>{product.name}</strong><span>{product.category} · {product.gallery?.length ?? 0} vistas</span></div></div></td>
                <td>{product.composition}</td>
                <td>{hasDiscount(product) ? <><s>{formatPrice(product.price)}</s> <strong>{formatPrice(getSalePrice(product))}</strong></> : formatPrice(product.price)}</td>
                <td><div className="admin-row-actions">{pendingDeleteId === product.id ? <><span className="admin-confirm-label">¿Eliminar?</span><button className="admin-icon-button admin-icon-button--danger" type="button" onClick={() => { void confirmDelete(product.id) }} aria-label={`Confirmar eliminación de ${product.name}`} title="Confirmar eliminación"><Check size={16} /></button><button className="admin-icon-button" type="button" onClick={() => setPendingDeleteId(null)} aria-label="Cancelar eliminación" title="Cancelar"><X size={16} /></button></> : <><button className="admin-icon-button" type="button" disabled={!adminProductsLoaded} onClick={() => { const adminProduct = adminProducts.find((item) => item.id === product.id); setDraft(productToDraft(adminProduct ?? product)); setFormError('') }} aria-label={`Editar ${product.name}`} title="Editar"><Pencil size={16} /></button><button className="admin-icon-button admin-icon-button--danger" type="button" onClick={() => setPendingDeleteId(product.id)} aria-label={`Eliminar ${product.name}`} title="Eliminar"><Trash2 size={16} /></button></>}</div></td>
              </tr>
            ))}
            {filteredProducts.length === 0 && <tr><td className="admin-empty" colSpan={4}>No hay productos que coincidan con la búsqueda.</td></tr>}
          </tbody></table></div>
        </section>
      )}
      </div>

      <div id="admin-section-inventory" hidden={activeSection !== 'inventory'}>
        <section className="admin-blank-inventory" aria-labelledby="blank-inventory-title">
          <div className="admin-inventory__toolbar">
            <div>
              <p className="eyebrow">Materia prima para estampar</p>
              <h2 id="blank-inventory-title">Inventario sin estampar</h2>
              <p className="admin-hint">Carga el stock físico disponible por diseño, color y talle. Al crear un pedido se descuenta automáticamente la variante elegida.</p>
            </div>
          </div>
          {inventoryMessage && <p className="admin-settings-panel__message" role="status">{inventoryMessage}</p>}
          <div className="admin-table-wrap">
            <table className="admin-table admin-blank-inventory__table">
              <thead><tr><th scope="col">Producto / diseño</th><th scope="col">Color de prenda</th>{sizes.map((size) => <th key={size} scope="col">{size}</th>)}<th scope="col">Acciones</th></tr></thead>
              <tbody>
                {inventoryProducts.flatMap((product) => {
                  const colors = product.colors?.length ? product.colors : [{ name: 'Sin color especificado', hex: '', imageIndexes: [] }]
                  return colors.map((color, colorIndex) => {
                    const stock = inventoryStock(product, color.name)
                    return (
                      <tr key={`${product.id}-${color.name}`}>
                        {colorIndex === 0 && <td rowSpan={colors.length}><div className="admin-product-cell"><img src={getProductImage(product)} alt="" width="55" height="64" /><div><strong>{product.name}</strong><span>{product.category}</span></div></div></td>}
                        <td><span className="admin-inventory-color"><span style={{ backgroundColor: color.hex || '#eef1ef' }} />{color.name}</span></td>
                        {sizes.map((size) => <td key={size}><input className="admin-inventory-input" type="number" min="0" step="1" value={stock[size] ?? 0} aria-label={`Stock de ${product.name}, ${color.name}, talle ${size}`} onChange={(event) => updateInventoryStock(product.id, color.name, size, Number(event.target.value))} /></td>)}
                        {colorIndex === 0 && <td rowSpan={colors.length}><button className="button button--dark" type="button" disabled={savingInventoryId === product.id} onClick={() => { void saveInventory(product) }}><Check size={15} /> {savingInventoryId === product.id ? 'Guardando…' : 'Guardar'}</button></td>}
                      </tr>
                    )
                  })
                })}
                {inventoryProducts.length === 0 && <tr><td className="admin-empty" colSpan={10}>Todavía no hay productos físicos en el inventario.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>

          <div id="admin-section-orders" hidden={activeSection !== 'orders'}>
          <div className="admin-order-panel">
            <div className="admin-order-panel__header"><p className="eyebrow">Pedidos</p><h3>Estado de operaciones</h3></div>
            {correoStatus && !correoStatus.configured && <p className="admin-form-error" role="status">Correo Argentino sin configurar. Faltan: {describeShippingMissing(correoStatus.missing)}. Completa los datos operativos abajo; las credenciales se configuran en el servidor.</p>}
            <AdminShippingSettings onStatusChange={setCorreoStatus} />
            <div className="admin-order-list">{orders.length ? orders.map((order) => (
              <article key={order.id} className="admin-order-card">
                <div className="admin-order-card__meta"><strong>{order.reference}</strong><span>{order.userName} · {order.userEmail}</span></div>
                <div className="admin-order-card__detail"><span>{new Date(`${order.createdAt.replace(' ', 'T')}Z`).toLocaleDateString('es-AR')}</span><strong>{formatPrice(order.totalArs)}</strong></div>
                <div className="admin-order-card__actions">
                  <span className={`admin-order-status admin-order-status--${order.status}`}>{orderStatusLabel(order.status)}</span>
                  <select value={order.status} onChange={(event) => { void setOrderStatus(order.id, event.target.value as OrderStatus) }} aria-label={`Actualizar estado de ${order.reference}`}>
                    <option value="pending_payment">Pendiente</option>
                    <option value="paid">Pagado</option>
                    <option value="shipped">Enviado</option>
                    <option value="delivered">Entregado</option>
                    <option value="cancelled">Cancelado</option>
                  </select>
                </div>
                <div className="admin-order-card__shipping">
                  <p>{order.shipping.method === 'pickup' ? 'Retiro en persona' : 'Envío'}: {order.shipping.name} · {order.shipping.phone}{order.shipping.method === 'delivery' && order.shipping.street ? ` · ${order.shipping.street}, ${order.shipping.city}, ${order.shipping.province} (${order.shipping.postalCode})` : ''}{order.shipping.notes ? ` · “${order.shipping.notes}”` : ''}</p>
                  <p>{order.items.map((item) => `${item.quantity}× ${item.name} · Talle ${item.size}${item.color ? ` · Color ${item.color}` : ''}`).join(', ')}</p>
                  {order.status === 'paid' && (
                    <div className="admin-tracking-form">
                      {order.shipping.method === 'delivery' && correoStatus?.configured && !order.miCorreoImported && (
                        order.correoArgentino
                          ? <>
                              <a href={`/api/admin/orders/${order.id}/correo-argentino/label`} target="_blank" rel="noreferrer">Ver rótulo (PDF)</a>
                              <button type="button" disabled={correoBusyId === order.id} onClick={() => { void cancelCorreoShipment(order.id) }}>Cancelar envío Correo Argentino</button>
                            </>
                          : <button type="button" disabled={correoBusyId === order.id} onClick={() => { void createCorreoShipment(order.id) }}>Generar envío Correo Argentino</button>
                      )}
                      {order.miCorreoImported && <span>Pedido importado anteriormente a MiCorreo. Verifica su envío antes de generar otro.</span>}
                      <input placeholder="Transporte (Andreani, Correo…)" value={trackingDrafts[order.id]?.carrier ?? order.carrier} onChange={(event) => updateTracking(order.id, 'carrier', event.target.value)} />
                      <input placeholder="Código de seguimiento" value={trackingDrafts[order.id]?.trackingCode ?? order.trackingCode} onChange={(event) => updateTracking(order.id, 'trackingCode', event.target.value)} />
                      <input placeholder="Link de seguimiento (opcional)" value={trackingDrafts[order.id]?.trackingUrl ?? order.trackingUrl} onChange={(event) => updateTracking(order.id, 'trackingUrl', event.target.value)} />
                      <button type="button" onClick={() => { void setOrderStatus(order.id, 'shipped') }}>Marcar como enviado</button>
                    </div>
                  )}
                  {order.status === 'shipped' && order.trackingCode && <p>{order.carrier} · {order.trackingCode}</p>}
                </div>
              </article>
            )) : <p className="admin-empty">Todavía no hay pedidos registrados.</p>}</div>
          </div>
          </div>

          <div id="admin-section-settings" hidden={activeSection !== 'settings'}>
          {settings && (
            <form className="admin-settings-panel" onSubmit={(event) => { void saveSettings(event) }}>
              <div className="admin-order-panel__header"><p className="eyebrow">Tienda</p><h3>Envíos y datos legales</h3></div>
              <div className="admin-form-grid">
                <label className="admin-field"><span>Costo de envío general (ARS)</span><input type="number" min="0" step="1" value={settings.shippingCostArs} onChange={(event) => updateSetting('shippingCostArs', event.target.value)} /></label>
                <label className="admin-field"><span>Envío gratis desde (ARS, 0 = nunca)</span><input type="number" min="0" step="1" value={settings.freeShippingThresholdArs} onChange={(event) => updateSetting('freeShippingThresholdArs', event.target.value)} /></label>
                <label className="admin-field admin-field--wide"><span>Dirección de retiro (vacío = sin retiro)</span><input maxLength={200} value={settings.pickupAddress} onChange={(event) => updateSetting('pickupAddress', event.target.value)} /></label>
                <label className="admin-field"><span>Razón social</span><input maxLength={200} value={settings.legalName} onChange={(event) => updateSetting('legalName', event.target.value)} /></label>
                <label className="admin-field"><span>CUIT</span><input maxLength={200} value={settings.taxId} onChange={(event) => updateSetting('taxId', event.target.value)} /></label>
                <label className="admin-field admin-field--wide"><span>Domicilio legal</span><input maxLength={200} value={settings.address} onChange={(event) => updateSetting('address', event.target.value)} /></label>
                <label className="admin-field"><span>Email de contacto</span><input type="email" maxLength={200} value={settings.email} onChange={(event) => updateSetting('email', event.target.value)} /></label>
                <label className="admin-field"><span>Teléfono</span><input maxLength={200} value={settings.phone} onChange={(event) => updateSetting('phone', event.target.value)} /></label>
              </div>
              {settingsMessage && <p className="admin-settings-panel__message" role="status">{settingsMessage}</p>}
              <div className="admin-editor__footer"><button className="button button--coral" type="submit"><Check size={16} aria-hidden="true" /> Guardar configuración</button></div>
            </form>
          )}
          <AdminProvinceRates />
          </div>

          <div id="admin-section-coupons" hidden={activeSection !== 'coupons'}>
          <AdminCoupons />
          </div>
          <div id="admin-section-gift-cards" hidden={activeSection !== 'gift-cards'}>
          <AdminGiftCards />
          </div>

          <section id="admin-section-newsletter" className="admin-newsletter-panel" aria-labelledby="admin-newsletter-title" hidden={activeSection !== 'newsletter'}>
            <div className="admin-order-panel__header"><div><p className="eyebrow">Newsletter</p><h3 id="admin-newsletter-title">Suscriptores <span>({newsletterSubscribers.length})</span></h3></div></div>
            {newsletterSubscribers.length ? <ul className="admin-newsletter-list">
              {newsletterSubscribers.map((subscriber) => (
                <li key={subscriber.id} className="admin-newsletter-row">
                  <div><strong>{subscriber.email}</strong><time dateTime={subscriber.createdAt}>{new Date(`${subscriber.createdAt.replace(' ', 'T')}Z`).toLocaleDateString('es-AR')}</time></div>
                  {pendingNewsletterDeleteId === subscriber.id ? <div className="admin-row-actions"><span className="admin-confirm-label">¿Dar de baja?</span><button className="admin-icon-button admin-icon-button--danger" type="button" onClick={() => { void deleteNewsletterSubscriber(subscriber.id) }} aria-label={`Confirmar baja de ${subscriber.email}`} title="Confirmar baja"><Check size={16} /></button><button className="admin-icon-button" type="button" onClick={() => setPendingNewsletterDeleteId(null)} aria-label="Cancelar baja" title="Cancelar"><X size={16} /></button></div> : <button className="admin-icon-button admin-icon-button--danger" type="button" onClick={() => setPendingNewsletterDeleteId(subscriber.id)} aria-label={`Dar de baja a ${subscriber.email}`} title="Dar de baja"><Trash2 size={16} /></button>}
                </li>
              ))}
            </ul> : <p className="admin-empty">Todavía no hay suscriptores.</p>}
          </section>

          <section id="admin-section-messages" className="admin-contact-panel" aria-labelledby="admin-contact-title" hidden={activeSection !== 'messages'}>
            <div className="admin-order-panel__header"><div><p className="eyebrow">Contacto</p><h3 id="admin-contact-title">Mensajes <span>({contactMessages.length})</span></h3></div><span className="admin-contact-panel__unread">{contactMessages.filter((message) => !message.isRead).length} sin leer</span></div>
            {contactMessages.length ? <div className="admin-contact-list">
              {contactMessages.map((message) => (
                <details className={`admin-contact-message${message.isRead ? '' : ' is-unread'}`} key={message.id}>
                  <summary><span><strong>{message.subject}</strong><small>{message.subject.startsWith('Botón de arrepentimiento · Pedido ') ? `AR-${message.id} · ` : ''}{message.name} · {message.email}</small></span><time dateTime={message.createdAt}>{new Date(`${message.createdAt.replace(' ', 'T')}Z`).toLocaleDateString('es-AR')}</time></summary>
                  <div className="admin-contact-message__body"><p>{message.message}</p><span className={message.emailSent ? 'is-email-sent' : 'is-email-pending'}>{message.emailSent ? 'Email enviado' : 'Email pendiente'}</span>{!message.isRead && <button type="button" onClick={() => { void markContactMessageRead(message.id) }}><Check size={14} aria-hidden="true" /> Marcar leído</button>}</div>
                </details>
              ))}
            </div> : <p className="admin-empty">Todavía no hay mensajes de contacto.</p>}
          </section>
    </section>
  )
}

export default ProductAdmin
