import test from "node:test"
import assert from "node:assert/strict"
import { europeanSize, normalizeShoes } from "../src/skateshoes.mjs"

const feed = { id: "test", baseUrl: "https://shop.example", shop: "Test" }
const shoe = {
  id: 1, title: "Chaussure de skate enfant Exemple Mid", vendor: "Exemple", product_type: "chaussure",
  handle: "exemple-mid", tags: [], body_html: "Semelle cupsole", images: [{ src: "https://shop.example/p.jpg" }],
  options: [{ name: "Couleur", position: 1 }, { name: "Taille", position: 2 }],
  variants: [
    { id: 11, option1: "Black", option2: "7 US – 39 EU", price: "55", compare_at_price: "80", available: true },
    { id: 12, option1: "Black", option2: "9 US – 42 EU", price: "80", compare_at_price: "80", available: true },
    { id: 13, option1: "Black", option2: "43", price: "40", available: false },
    { id: 14, option1: "Black", option2: "42.5", price: "40" },
    { id: 15, option1: "White", option2: "42 2/3", price: "85", available: true }
  ]
}
test("European sizes preserve thirds and explicit US/EU pairs", () => {
  for (const [label, expected] of [["9.5 US – 42,5 EU", "42.5"], ["EU 42⅔", "42 2/3"], ["42½", "42.5"], ["42 1/3", "42 1/3"], ["9 US", null], ["42/43", null]]) {
    assert.equal(europeanSize(label, "Pointure"), expected)
  }
  assert.equal(europeanSize("42", "Taille US"), null)
})
test("one colourway groups only purchasable sizes, with their own price and reduction", () => {
  const [black, white] = normalizeShoes(feed, shoe)
  assert.deepEqual(black.variants, [
    { variantId: "11", size: "39", price: 55, regularPrice: 80 },
    { variantId: "12", size: "42", price: 80 }
  ])
  assert.deepEqual(black.specs, { color: "Noir", audience: "Enfant", cut: "Mi-montante", sole: "Cupsole" })
  assert.notEqual(black.canonicalKey, white.canonicalKey)
  assert.equal(white.variants[0].size, "42 2/3")
})
test("ordinary sneakers, laces, and products without explicit stock are skipped", () => {
  for (const product of [{ ...shoe, title: "Sneaker lifestyle" }, { ...shoe, title: "Lacets de skate" },
    { ...shoe, variants: [] }]) assert.deepEqual(normalizeShoes(feed, product), [])
})
