import assert from 'node:assert/strict'
import test from 'node:test'
import { adjustDetailedInventory, normalizeStockBySize, stockForColorAndSize, totalDetailedStock } from './inventory.mjs'

const sizes = ['S', 'M', 'L']

test('normaliza y valida el inventario sin estampar', () => {
  assert.deepEqual(normalizeStockBySize({ M: 2 }, sizes), { S: 0, M: 2, L: 0 })
  assert.throws(() => normalizeStockBySize({ M: -1 }, sizes), /mayores o iguales a cero/)
  assert.throws(() => normalizeStockBySize({ XXL: 1 }, sizes), /mayores o iguales a cero/)
})

test('suma, consulta y ajusta stock por color y talle', () => {
  const colors = [
    { name: 'Negro', stockBySize: { S: 2, M: 1, L: 0 } },
    { name: 'Blanco', stockBySize: { S: 1, M: 3, L: 4 } },
  ]
  assert.equal(stockForColorAndSize(colors, { M: 8 }, 'Blanco', 'M'), 3)
  assert.deepEqual(totalDetailedStock(colors, sizes), { S: 3, M: 4, L: 4 })
  const adjusted = adjustDetailedInventory(colors, 'Blanco', 'M', -2)
  assert.equal(adjusted[1].stockBySize.M, 1)
  assert.equal(colors[1].stockBySize.M, 3)
  assert.throws(() => adjustDetailedInventory(colors, 'Negro', 'L', -1), /No hay stock suficiente/)
})

test('conserva compatibilidad con stock general por talle', () => {
  assert.equal(stockForColorAndSize([{ name: 'Negro' }], { M: 5 }, 'Negro', 'M'), 5)
})
