import { readFile, writeFile, rename } from "node:fs/promises"
import { fetchJson } from "./fetch-json.mjs"
import { gzipSync } from "node:zlib"
import { normalizeShoes } from "./skateshoes.mjs"

const feeds = JSON.parse(await readFile(new URL("../feeds.json", import.meta.url)))
const products = []
const sources = []
for (const feed of feeds.filter(feed => feed.kind === "shopify" && feed.shoeCollection)) {
  const rows = new Map()
  try {
    for (let page = 1; ; page++) {
      const url = new URL("/collections/" + feed.shoeCollection + "/products.json", feed.baseUrl)
      url.search = new URLSearchParams({ limit: 250, page })
      const { products: items } = await fetchJson(url)
      if (!Array.isArray(items)) throw Error("Catalogue illisible")
      for (const item of items) for (const row of normalizeShoes(feed, item)) rows.set(row.id, row)
      if (items.length < 250) break
      if (page >= 40) throw Error("Pagination incomplète")
    }
    sources.push({ id: feed.id, status: "ok", models: rows.size })
    products.push(...rows.values())
  } catch (error) {
    sources.push({ id: feed.id, status: "error", message: error.message })
    console.error(feed.shop, error.message)
  }
}
const output = new URL("../data/skateshoes.json.gz", import.meta.url)
const temporary = new URL("../data/skateshoes.tmp", import.meta.url)
await writeFile(temporary, gzipSync(JSON.stringify({ generatedAt: new Date().toISOString(), sources, products }), { level: 9 }))
await rename(temporary, output)
console.log(products.length + " modèles-coloris, " + products.reduce((sum, p) => sum + p.variants.length, 0) + " offres en pointure")
