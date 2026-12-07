import { readFile, writeFile, rename } from "node:fs/promises"
import { fetchJson } from "./fetch-json.mjs"
import { gzipSync } from "node:zlib"
import { normalizeShoes } from "./skateshoes.mjs"
import { wooShoes } from "./woo-shoes.mjs"

import { magentoShoes, prestaShoes } from "./listing-shoes.mjs"

async function shopifyShoes(feed) {
  const rows = new Map()
  for (const handle of [feed.shoeCollection].flat()) {
    const dedicated = /chausse?ures?-de-skate|skate-shoes/.test(handle)
    for (let page = 1; ; page++) {
      const url = new URL("/collections/" + handle + "/products.json", feed.baseUrl)
      url.search = new URLSearchParams({ limit: 250, page })
      const { products } = await fetchJson(url)
      if (!Array.isArray(products)) throw Error("Catalogue Shopify illisible")
      for (const p of products) for (const row of normalizeShoes(feed, p, dedicated)) rows.set(row.id, row)
      if (products.length < 250) break
      if (page >= 40) throw Error("Pagination Shopify incomplète")
    }
  }
  return [...rows.values()]
}

const feeds = JSON.parse(await readFile(new URL("../feeds.json", import.meta.url)))
const enabled = feeds.filter(f => f.shoeCollection || f.shoeCategories || f.shoeListing)
const results = []
let next = 0
async function worker() {
  while (next < enabled.length) {
    const index = next++
    const feed = enabled[index]
    try {
      const importer = feed.shoeCollection ? shopifyShoes : feed.shoeCategories ? wooShoes : feed.kind === "prestashop" ? prestaShoes : magentoShoes
      const products = await importer(feed)
      results[index] = { products, source: { id: feed.id, status: "ok", models: products.length } }
      console.log(feed.id, products.length)
    } catch (error) {
      results[index] = { products: [], source: { id: feed.id, status: "error", message: error.message } }
      console.error(feed.id, error.message)
    }
  }
}
await Promise.all(Array.from({ length: Math.min(5, enabled.length) }, worker))
const products = results.flatMap(r => r.products)
if (!products.length) throw Error("Aucun stock de skateshoes vérifié")
const output = new URL("../data/skateshoes.json.gz", import.meta.url)
const temporary = new URL("../data/skateshoes.tmp", import.meta.url)
await writeFile(temporary, gzipSync(JSON.stringify({ generatedAt: new Date().toISOString(), sources: results.map(r => r.source), products }), { level: 9 }))
await rename(temporary, output)
console.log(products.length + " modèles-coloris, " + products.reduce((sum, p) => sum + p.variants.length, 0) + " offres en pointure")
