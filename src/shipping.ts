import type { ShippingDetails, StoreConfig } from './api'

export const calculateShipping = (subtotal: number, method: ShippingDetails['method'], shipping: StoreConfig['shipping'] | null, province = '') => {
  if (!shipping || method === 'pickup') return 0
  if (shipping.freeThresholdArs > 0 && subtotal >= shipping.freeThresholdArs) return 0
  return shipping.provinceCostsArs[province] ?? shipping.costArs
}

export const estimateDeliveryWindow = (method: ShippingDetails['method'] | 'digital', province = ''): [number, number] | null => {
  if (method === 'digital') return [0, 0]
  if (method === 'pickup') return [1, 2]
  if (!province) return null
  if (['Ciudad Autónoma de Buenos Aires', 'Buenos Aires'].includes(province)) return [2, 4]
  if (['Chubut', 'Santa Cruz', 'Tierra del Fuego', 'Río Negro', 'Neuquén'].includes(province)) return [5, 10]
  return [3, 7]
}

const addBusinessDays = (date: Date, days: number) => {
  const result = new Date(date)
  let remaining = days
  while (remaining > 0) {
    result.setDate(result.getDate() + 1)
    if (result.getDay() !== 0 && result.getDay() !== 6) remaining -= 1
  }
  return result
}

export const formatDeliveryEstimate = (method: ShippingDetails['method'] | 'digital', province = '', now = new Date()) => {
  const window = estimateDeliveryWindow(method, province)
  if (!window) return ''
  if (window[0] === 0) return 'Disponible inmediatamente después del pago'
  const format = (date: Date) => new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short' }).format(date)
  const start = addBusinessDays(now, window[0])
  const end = addBusinessDays(now, window[1])
  return method === 'pickup' ? `Listo para retirar entre el ${format(start)} y el ${format(end)}` : `Llegaría entre el ${format(start)} y el ${format(end)}`
}
