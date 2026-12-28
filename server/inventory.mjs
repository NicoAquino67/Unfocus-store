export const unspecifiedInventoryColor = 'Sin color especificado'

export const normalizeStockBySize = (input, sizes) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const stock = Object.fromEntries(Object.entries(input).map(([size, value]) => [size, Number(value)]))
  if (Object.entries(stock).some(([size, value]) => !sizes.includes(size) || !Number.isSafeInteger(value) || value < 0)) {
    throw new Error('El inventario por talle debe contener números enteros mayores o iguales a cero.')
  }
  return Object.fromEntries(sizes.map((size) => [size, Number(stock[size] ?? 0)]))
}

export const hasDetailedInventory = (colors) =>
  colors.some((color) => color.stockBySize && typeof color.stockBySize === 'object')

export const stockForColorAndSize = (colors, fallbackStockBySize, color, size) => {
  const normalizedColor = String(color || '').trim() || unspecifiedInventoryColor
  if (!hasDetailedInventory(colors)) return Number(fallbackStockBySize?.[size] ?? 0)
  const entry = colors.find((candidate) => candidate.name === normalizedColor)
  return Number(entry?.stockBySize?.[size] ?? 0)
}

export const totalDetailedStock = (colors, sizes) => Object.fromEntries(
  sizes.map((size) => [size, colors.reduce((total, color) => total + Number(color.stockBySize?.[size] ?? 0), 0)]),
)

export const adjustDetailedInventory = (colors, color, size, delta) => {
  if (!hasDetailedInventory(colors)) return colors
  const normalizedColor = String(color || '').trim() || unspecifiedInventoryColor
  const entry = colors.find((candidate) => candidate.name === normalizedColor)
  if (!entry) throw new Error(`No se encontró el color ${normalizedColor} en el inventario.`)
  const next = Number(entry.stockBySize?.[size] ?? 0) + delta
  if (next < 0) throw new Error(`No hay stock suficiente para el color ${normalizedColor}, talle ${size}.`)
  return colors.map((candidate) => candidate === entry
    ? { ...candidate, stockBySize: { ...(candidate.stockBySize ?? {}), [size]: next } }
    : candidate)
}
