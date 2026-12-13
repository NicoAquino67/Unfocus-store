const defaultLink = 'http://qr.afip.gob.ar/?qr=mM7D7oMwCOi5daJZly5JLA,,'
const defaultImage = 'https://www.afip.gob.ar/images/f960/DATAWEB.jpg'

function officialUrl(value, allowQrHttp = false) {
  let url
  try {
    url = new URL(value)
  } catch {
    return false
  }
  const host = url.hostname.toLowerCase()
  if (url.username || url.password || url.port) return false
  if (allowQrHttp && url.protocol === 'http:' && host === 'qr.afip.gob.ar' && url.pathname === '/') return true
  return url.protocol === 'https:' &&
    ['afip.gob.ar', 'arca.gob.ar'].some((domain) => host === domain || host.endsWith(`.${domain}`))
}

export function readDataFiscalConfig(env = process.env) {
  const link = env.DATA_FISCAL_LINK?.trim() || ''
  const image = env.DATA_FISCAL_IMAGE_URL?.trim() || ''
  if (!link && !image) return { link: defaultLink, image: defaultImage }
  if (link.length > 2048 || image.length > 2048 || !officialUrl(link, true) || !officialUrl(image)) {
    throw new Error('DATA_FISCAL_LINK y DATA_FISCAL_IMAGE_URL deben ser URLs oficiales de ARCA/AFIP válidas.')
  }
  return { link, image }
}
