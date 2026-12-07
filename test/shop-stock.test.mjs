import test from "node:test"
import assert from "node:assert/strict"
import { shoeSize } from "../src/skateshoes.mjs"
import { wooShoeModel } from "../src/woo-shoes.mjs"
import { prestaShoeModel, magentoModels } from "../src/listing-shoes.mjs"

const feed = { id: "test", baseUrl: "https://shop.example", shop: "Test" }

test("market sizes retain the shop's units and exact thirds", () => {
  for (const [label, group, expected] of [
    ["9 ( EUROPE 42 )", "Taille", "42"], ["8.5 US / 41.5 UE", "Taille", "41.5"],
    ["8.5us/42", "Taille", "42"], ["EU38 / UK5 / US6", "Taille", "38"],
    ["10(US) 43(EU)", "Taille", "43"], ["41.1/3", "Taille", "41 1/3"],
    ["États-Unis 9,5", "Taille US", "US 9.5"], ["8", "Pointure UK", "UK 8"],
    ["8", "Taille", null], ["42/43", "Taille", null]
  ]) assert.equal(shoeSize(label, group), expected)
})

test("WooCommerce resolves a shop's size slug and ignores backorder, missing availability and unrelated variations", () => {
  const product = { id: 21, name: "Dunk Low Pro", brands: [{name:"Nike SB"}],
    permalink: "https://shop.example/dunk", images: [{src:"image"}], attributes: [
      {name:"Pointure", taxonomy:"pa_pointure", has_variations:true, terms:[{slug:"425", name:"42.5"}]}] }
  const offer = { id:32, parent:21, type:"variation", is_in_stock:true, is_on_backorder:false, is_purchasable:true,
    permalink:"https://shop.example/dunk?attribute_pa_pointure=425", prices:{currency_code:"EUR", currency_minor_unit:2, price:"7000",regular_price:"9000"} }
  const [p] = wooShoeModel(feed,product,[offer,{...offer,id:33,is_on_backorder:true},{...offer,parent:54},{...offer,is_in_stock:null}])
  assert.deepEqual(p.variants,[{variantId:"32",size:"42.5",price:70,regularPrice:90,url:offer.permalink}])
})

test("PrestaShop requires positive quantity for the identified combination", () => {
  const p={id_product:15,id_product_attribute:82,available_for_order:"1",active:"1",quantity:1,name:"Nike SB Dunk Low",
    manufacturer_name:"Nike SB",url:"https://shop.example/15-82-dunk.html#/1-pointure-42",attributes:{1:{group:"Taille",name:"42"}},
    cover:{medium:{url:"image"}},price_amount:"75",regular_price_amount:"85"}
  assert.equal(prestaShoeModel(feed,p).variants[0].url,p.url)
  assert.equal(prestaShoeModel(feed,{...p,quantity:0,quantity_all_versions:25}),null)
})

test("Magento uses the salable matrix when unavailable options appear in the selector", () => {
  const config={productId:"123",currencyFormat:"€%s",canDisplayShowOutOfStockStatus:true,
    attributes:{a:{id:"12",code:"taille",label:"Pointure",options:[
      {id:"42",label:"42",products:["1"]},{id:"44",label:"44",products:["2"]}]}},
    salable:{12:{42:["1"]}},optionPrices:{1:{finalPrice:{amount:50},oldPrice:{amount:70}},2:{finalPrice:{amount:20}}}}
  const html='<li class="product-item"><a class="product-item-link" href="/nike-sb-dunk">Nike SB Dunk</a><img src="/photo.jpg"><span class="price" data-product-id="123">50 €</span></li><script type="application/json">'+JSON.stringify(config)+'</script>'
  const p=magentoModels(feed,html,feed.baseUrl).rows[0]
  assert.deepEqual(p.variants,[{variantId:"1",size:"42",price:50,regularPrice:70,url:"https://shop.example/nike-sb-dunk#12=42"}])
})
