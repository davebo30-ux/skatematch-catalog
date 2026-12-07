import { plain } from "./normalizer.mjs"

const skateEvidence = /\b(skate(?:board(?:ing)?|shoes?|r|rs)?|nike sb|new balance numeric|cons ctas)\b/
const accessories = /\b(lacets?|semelles? interieures?|insoles?|slippers?|chaussons?|sandales?|shoe goo|roller|inline|bmx|snowboard|apres[- ]ski)\b/
const colors = { black: "Noir", noir: "Noir", white: "Blanc", blanc: "Blanc", grey: "Gris", gray: "Gris", gris: "Gris", blue: "Bleu", navy: "Bleu", bleu: "Bleu", green: "Vert", vert: "Vert", red: "Rouge", rouge: "Rouge", brown: "Marron", marron: "Marron", rose: "Rose", pink: "Rose", jaune: "Jaune", yellow: "Jaune", beige: "Beige", violet: "Violet", purple: "Violet" }

// Only a merchant's explicit EU size or an unambiguous European-scale option.
// Keep thirds distinct from neighbouring whole and half sizes.
export function europeanSize(label, optionName) {
  const size = String(label ?? "").replaceAll("⅓", " 1/3").replaceAll("⅔", " 2/3")
    .replaceAll("½", ".5").replaceAll(",", ".").trim()
  const number = "(\\d{2}(?:\\.\\d+|\\s+[12]/3)?)"
  const explicit = size.match(new RegExp(number + "\\s*(?:EU|EUR|FR)\\b", "i"))
    || size.match(new RegExp("\\b(?:EU|EUR|FR)\\s*" + number + "(?![.\\d/])", "i"))
  const value = explicit?.[1] ?? (!/\b(us|uk|cm)\b/i.test(optionName) && size.match(new RegExp("^" + number + "$"))?.[1])
  if (!value || parseFloat(value) < 16 || parseFloat(value) > 55) return null
  return value.trim().replace(/\s+/g, " ").replace(/\.0$/, "")
}

export function normalizeShoes(feed, product) {
  const title = product.title?.trim()
  const brand = product.vendor?.trim()
  const type = plain(product.product_type)
  if (!title || !brand || !product.id || !product.handle || !/\b(chaussures?|shoes?|skateshoes?|footwear)\b/.test(type)) return []
  const labels = plain([title, ...(product.tags || [])].join(" "))
  const description = plain((product.body_html || "").replace(/<[^>]*>/g, " "))
  if (accessories.test(plain(title)) || !skateEvidence.test(labels + " " + description)) return []
  const options = product.options || []
  const sizeOption = options.find(o => /taille|pointure|size/i.test(o.name))
  if (!sizeOption) return []
  const colorOption = options.find(o => /couleur|colou?r/i.test(o.name))
  const groups = new Map()
  for (const variant of product.variants || []) {
    const size = europeanSize(variant["option" + sizeOption.position], sizeOption.name)
    const price = Number(variant.price)
    if (variant.available !== true || !variant.id || !size || !Number.isFinite(price) || price <= 0) continue
    const colorway = String(colorOption && variant["option" + colorOption.position] || "").trim()
    const variants = groups.get(colorway) || []
    const regular = Number(variant.compare_at_price)
    variants.push({ variantId: String(variant.id), size, price,
      ...(Number.isFinite(regular) && regular > price ? { regularPrice: regular } : {}) })
    groups.set(colorway, variants)
  }
  const specs = {}
  if (/\b(enfants?|kids?|youth|junior)\b/.test(labels)) specs.audience = "Enfant"
  else if (/\b(adultes?|hommes?|femmes?|mens?|womens?)\b/.test(labels)) specs.audience = "Adulte"
  const evidence = labels + " " + description
  if (/\bcupsole\b/.test(evidence) && !/\bvulc(?:anise\w*)?\b/.test(evidence)) specs.sole = "Cupsole"
  else if (/\bvulc(?:anise\w*)?\b/.test(evidence) && !/\bcupsole\b/.test(evidence)) specs.sole = "Vulcanisée"
  const cut = plain(title).match(/\b(low|basse|mid|mi[- ]montante|hi|high|montante)\b/)
  if (cut) specs.cut = /low|basse/.test(cut[1]) ? "Basse" : /mid|mi-/.test(cut[1]) ? "Mi-montante" : "Montante"
  return Array.from(groups, ([colorway, variants]) => {
    const color = colors[plain(colorway).split(" ")[0]] || colorway
    const variantImage = product.images?.find(img => img.variant_ids?.some(id => variants.some(v => v.variantId === String(id))))
    const imageUrl = variantImage?.src || product.images?.[0]?.src
    const name = title.replace(/^chaussures? de skate\s+/i, "")
    const model = plain(name).replace(/[^a-z0-9]+/g, " ").trim()
    // A missing colour is never sufficient evidence for cross-shop merging.
    const canonicalKey = colorway ? ["shoe", plain(brand), model, plain(colorway)].join("|")
      : "shoe|" + feed.id + "|" + product.id
    return { id: feed.id + ":shoe:" + product.id + ":" + encodeURIComponent(colorway), canonicalKey,
      source: feed.id, shop: feed.shop, brand, name, imageUrl,
      productUrl: feed.baseUrl + "/products/" + product.handle, specs: { ...specs, ...(color ? { color } : {}) }, variants }
  }).filter(row => row.imageUrl)
}
