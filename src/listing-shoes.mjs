import { extractCatalogPage } from "./html-catalog.mjs"
import { fetchJson, headers } from "./fetch-json.mjs"
import { shoeSize, shoeBrand, isSkateShoe } from "./skateshoes.mjs"

function model(feed, p, variants) {
  const id = feed.id + ":shoe:" + p.id
  return { id, canonicalKey: id, source: feed.id, shop: feed.shop, brand: p.brand, name: p.name,
    imageUrl: p.imageUrl, productUrl: p.productUrl, specs: p.specs || {}, variants }
}

export function magentoModels(feed, html, pageUrl) {
  const page = extractCatalogPage(html, pageUrl)
  const cards = new Map(page.products.map(p => [p.id, p]))
  const rows = []
  for (const match of html.matchAll(/<script\b[^>]*type=["'](?:application\/json|text\/x-magento-init)["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    if (!match[1].includes('"optionPrices"')) continue
    const script = JSON.parse(match[1])
    const config = script.productId ? script : Object.values(script).flatMap(Object.values).find(v => v?.jsonConfig)?.jsonConfig
    if (!config || typeof config.canDisplayShowOutOfStockStatus !== "boolean" || !config.currencyFormat?.includes("€")) continue
    const card = cards.get(String(config.productId))
    const attrs = Object.values(config.attributes || {})
    if (!card || attrs.length !== 1 || !/size|taille|pointure/i.test(attrs[0].code + " " + attrs[0].label)) continue
    const a = attrs[0]
    const path = new URL(card.productUrl).pathname
    const brand = card.brand || shoeBrand(path.split("/").pop() + " " + card.name)
    if (!brand || !isSkateShoe(card.name, brand, path, "", feed.id === "nozbone")) continue
    const variants = []
    for (const opt of a.options) {
      // The Magento storefront lists only salable children in options when out-of-stock display
      // is disabled. Otherwise its separate salable matrix is authoritative.
      const ids = config.canDisplayShowOutOfStockStatus ? config.salable?.[a.id]?.[opt.id] : opt.products
      const label = opt.label.replace(/^.*?\bsize\s+/i, "").replace(/(\d+) 5\s+us$/i, "$1.5 US")
      const pair = label.match(/^(?:[a-z ]+\s+)?\d+(?:[,.]\d+)?\s*\/\s*(\d{2}(?:[.,]\d+)?)(?:\s*eu)?$/i)
      const size = pair ? shoeSize(pair[1], "EU") : shoeSize(label, feed.shoeNativeSize || a.label)
      if (!size) continue
      for (const id of ids || []) {
        const price = config.optionPrices?.[id]?.finalPrice?.amount
        const regular = config.optionPrices?.[id]?.oldPrice?.amount
        if (!(price > 0) || !Number.isFinite(price)) continue
        const link = new URL(card.productUrl)
        link.hash = new URLSearchParams({ [a.id]: opt.id }).toString()
        variants.push({ variantId: String(id), size, price, url: link.href, ...(regular > price ? { regularPrice: regular } : {}) })
      }
    }
    if (variants.length) rows.push(model(feed, { ...card, brand }, variants))
  }
  return { rows, next: page.nextUrl }
}

export async function magentoShoes(feed) {
  const rows = new Map(), visited = new Set()
  let url = new URL(feed.shoeListing, feed.baseUrl)
  const hostname = url.hostname.replace(/^www\./, "")
  while (url) {
    if (url.hostname.replace(/^www\./, "") !== hostname || visited.has(url.href) || visited.size >= 100) throw Error("Pagination chaussures invalide")
    visited.add(url.href)
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(45000) })
    if (!response.ok) throw Error("HTTP " + response.status)
    const page = magentoModels(feed, await response.text(), response.url)
    for (const p of page.rows) rows.set(p.id, p)
    url = page.next && new URL(page.next)
  }
  return [...rows.values()]
}

export function prestaShoeModel(feed, p) {
  // A category row describes the selected combination. Other sizes in a selector
  // have no stock or price guarantee and must not inherit this combination's deal.
  const variant = p.id_product_attribute
  if (!(Number(variant) > 0) || !(Number(p.quantity) > 0) || String(p.available_for_order) !== "1" ||
      String(p.active) !== "1" || !p.url?.includes("#/")) return null
  const attrs = Object.values(p.attributes || {})
  const a = attrs.find(a => /taille|pointure|size/i.test(a.group))
  const size = a && shoeSize(a.name, a.group)
  const color = attrs.find(a => /couleur|color/i.test(a.group))?.name
  const brand = p.manufacturer_name || shoeBrand(p.name)
  const price = Number(p.price_amount), regular = Number(p.regular_price_amount)
  const image = p.cover?.bySize?.home_default?.url || p.cover?.medium?.url || p.cover?.large?.url
  if (!size || !image || !Number.isFinite(price) || price <= 0 || !brand || !isSkateShoe(p.name, brand, p.category_name, p.description_short || "")) return null
  return model(feed, { id: p.id_product, name: p.name, brand, productUrl: p.canonical_url || p.url,
    imageUrl: image, specs: color ? { color } : {} }, [{ variantId: String(variant), size, price,
    url: p.url, ...(regular > price ? { regularPrice: regular } : {}) }])
}

export async function prestaShoes(feed) {
  const rows = new Map()
  for (let page = 1; page <= 60; page++) {
    const url = new URL(feed.shoeListing, feed.baseUrl)
    url.searchParams.set("ajax", "1")
    url.searchParams.set("page", String(page))
    if (!feed.omitPageSize) url.searchParams.set("resultsPerPage", "48")
    const data = await fetchJson(url, 1, { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" })
    if (!data.products || !data.pagination) throw Error("Catalogue PrestaShop illisible")
    for (const p of Object.values(data.products)) {
      const row = prestaShoeModel(feed, p)
      if (row) rows.set(row.id, row)
    }
    if (page >= Number(data.pagination.pages_count || 1)) return [...rows.values()]
  }
  throw Error("Pagination PrestaShop incomplète")
}
