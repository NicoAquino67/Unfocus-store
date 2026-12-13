import assert from 'node:assert/strict'
import test from 'node:test'
import { readDataFiscalConfig } from './dataFiscal.mjs'

test('Data Fiscal usa el código oficial proporcionado cuando no hay configuración', () => {
  assert.deepEqual(readDataFiscalConfig({}), {
    link: 'http://qr.afip.gob.ar/?qr=mM7D7oMwCOi5daJZly5JLA,,',
    image: 'https://www.afip.gob.ar/images/f960/DATAWEB.jpg',
  })
})

test('Data Fiscal permite configurar ambas URLs oficiales y rechaza valores inseguros', () => {
  const config = readDataFiscalConfig({
    DATA_FISCAL_LINK: 'https://serviciosweb.afip.gob.ar/publico/qr/?p=ejemplo',
    DATA_FISCAL_IMAGE_URL: 'https://www.afip.gob.ar/images/f960/banner.png',
  })
  assert.equal(config.link, 'https://serviciosweb.afip.gob.ar/publico/qr/?p=ejemplo')
  assert.equal(readDataFiscalConfig({ DATA_FISCAL_LINK: 'http://qr.afip.gob.ar/?qr=example', DATA_FISCAL_IMAGE_URL: config.image }).link, 'http://qr.afip.gob.ar/?qr=example')
  assert.throws(() => readDataFiscalConfig({ DATA_FISCAL_LINK: config.link }), /URLs oficiales/)
  assert.throws(() => readDataFiscalConfig({ DATA_FISCAL_LINK: 'https://afip.gob.ar.example.test/', DATA_FISCAL_IMAGE_URL: config.image }), /URLs oficiales/)
  assert.throws(() => readDataFiscalConfig({ DATA_FISCAL_LINK: 'javascript:alert(1)', DATA_FISCAL_IMAGE_URL: config.image }), /URLs oficiales/)
  assert.throws(() => readDataFiscalConfig({ DATA_FISCAL_LINK: 'http://www.afip.gob.ar/', DATA_FISCAL_IMAGE_URL: config.image }), /URLs oficiales/)
  assert.throws(() => readDataFiscalConfig({ DATA_FISCAL_LINK: config.link, DATA_FISCAL_IMAGE_URL: 'http://qr.afip.gob.ar/' }), /URLs oficiales/)
})
