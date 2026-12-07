import { fetchJson } from "./fetch-json.mjs"
import { isSkateShoe, shoeSize, shoeBrand } from "./skateshoes.mjs"

function text(value = "") {
  return String(value).replace(/<[^>]*>/g, " ").replace(/&#(\d+);/g, (_, n) =>
    Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim()
}

export function wooShoeModel(feed, product, children) {
  const name = text(product.name)
  const attributes = product.attributes || []
  const brand = text(product.brands?.[0]?.name || attributes.find(a => /^(?:marque|brand)$/i.test(a.name))?.terms?.[0]?.name) || shoeBrand(name)
  const categories = (product.categories || []).map(c => text(c.name)).join(" ")
  const description = text(product.short_description || product.description)
  if (!name || !brand || !isSkateShoe(name, brand, categories, description)) return []
  const sizeAttr = attributes.find(a => /taille|pointure|size/i.test(a.name) && a.has_variations)
  const colorAttr = attributes.find(a => /couleur|colou?r/i.test(a.name))
  if (!sizeAttr) return []
  const groups = new Map()
  for (const child of children) {
    if (Number(child.parent) !== Number(product.id) || child.type !== "variation" || child.is_in_stock !== true ||
        child.is_purchasable !== true || child.is_on_backorder !== false || child.prices?.currency_code !== "EUR") continue
    const url = new URL(child.permalink)
    if (url.protocol !== "https:" || url.host.replace(/^www\./, "") !== new URL(feed.baseUrl).host.replace(/^www\./, "")) continue
    const selected = attr => {
      const key = "attribute_" + (attr.taxonomy || attr.name.toLowerCase())
      const slug = url.searchParams.get(key)
      return attr.terms?.find(t => t.slug === slug)?.name || slug
    }
    const size = shoeSize(selected(sizeAttr), sizeAttr.name)
    if (!size) continue
    const color = colorAttr ? text(colorAttr.has_variations ? selected(colorAttr) || "" : colorAttr.terms?.[0]?.name || "") : ""
    const divisor = 10 ** child.prices.currency_minor_unit
    const price = Number(child.prices.price) / divisor
    if (!Number.isFinite(price) || price <= 0) continue
    const regular = Number(child.prices.regular_price) / divisor
    if (!groups.has(color)) groups.set(color, [])
    groups.get(color).push({ variantId: String(child.id), size, price, url: url.href,
      ...(regular > price ? { regularPrice: regular } : {}) })
  }
  const audience = /\b(kids?|enfants?|junior|youth)\b/i.test(name + " " + categories) ? "Enfant"
    : /\b(men|girls|hommes?|femmes?|adultes?)\b/i.test(categories) ? "Adulte" : ""
  return Array.from(groups, ([color, variants]) => {
    const id = feed.id + ":shoe:" + product.id + ":" + encodeURIComponent(color)
    return { id, canonicalKey: id, source: feed.id, shop: feed.shop, brand,
      name, imageUrl: product.images?.[0]?.src, productUrl: product.permalink,
      specs: { ...(color ? { color } : {}), ...(audience ? { audience } : {}) }, variants }
  }).filter(p => p.imageUrl)
}

// Retrieve variations in bounded batches by ID. Store API prices and stock for the
// parent do not establish which individual size is available.
export async function wooShoes(feed) {
  const base = new URL("/wp-json/wc/store/v1/products", feed.baseUrl)
  const parents = new Map()
  for (const category of feed.shoeCategories) {
    for (let page = 1; page <= 60; page++) {
      const url = new URL(base)
      url.search = new URLSearchParams({ category, per_page: 100, page })
      const items = await fetchJson(url)
      if (!Array.isArray(items)) throw Error("Catalogue WooCommerce illisible")
      for (const p of items) if (p.type === "variable") parents.set(p.id, p)
      if (items.length < 100) break
      if (page === 60) throw Error("Pagination WooCommerce incomplète")
    }
  }
  const ids = [...new Set([...parents.values()].flatMap(p => (p.variations || []).map(v => v.id)))]
  const byParent = new Map()
  for (let index = 0; index < ids.length; index += 90) {
    const batch = ids.slice(index, index + 90)
    const url = new URL(base)
    url.search = new URLSearchParams({ type: "variation", include: batch.join(","), per_page: 100 })
    const items = await fetchJson(url)
    if (!Array.isArray(items) || items.some(v => !batch.includes(v.id))) throw Error("Filtre de variantes indisponible")
    for (const item of items) {
      if (!byParent.has(item.parent)) byParent.set(item.parent, [])
      byParent.get(item.parent).push(item)
    }
  }
  return [...parents.values()].flatMap(p => wooShoeModel(feed, p, byParent.get(p.id) || []))
}
