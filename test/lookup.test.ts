import assert from 'node:assert/strict';
import { parseProductPage, canonicalProductUrl } from '../lib/lookup.js';

const amazon = `<html><head><title>Amazon.ca: Shoei RF-1400 Helmet</title></head><body>
<span id="productTitle">   Shoei RF-1400 Helmet, Matte Black, Medium  </span>
<div id="corePriceDisplay_desktop_feature_div"><span class="a-price"><span class="a-offscreen">$649.99</span></span></div>
<div id="feature-bullets"><ul><li><span class="a-list-item">Snell M2020 certified</span></li><li class="aok-hidden"><span class="a-list-item">hidden</span></li><li><span class="a-list-item">Emergency quick release system</span></li></ul></div>
<div id="imgTagWrapperId"><img id="landingImage" src="https://m.media-amazon.com/images/I/abc._AC_SL1500_.jpg"></div>
</body></html>`;
const a = parseProductPage(amazon, 'https://www.amazon.ca/dp/B08XYZ1234');
assert.equal(a.title, 'Shoei RF-1400 Helmet, Matte Black, Medium');
assert.equal(a.price, '$649.99');
assert.equal(a.notes, 'Snell M2020 certified\nEmergency quick release system');
assert.ok(a.image.startsWith('https://m.media-amazon.com/'));
assert.equal(a.source, 'amazon');

const og = `<html><head><title>Kånken | Fjällräven</title>
<meta property="og:title" content="Kånken Backpack - Graphite">
<meta property="og:description" content="The classic 16 litre backpack.">
<meta property="og:image" content="/img/kanken.jpg">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Kånken","offers":{"@type":"Offer","price":"110.00","priceCurrency":"CAD"}}</script>
</head><body></body></html>`;
const b = parseProductPage(og, 'https://www.fjallraven.com/ca/en-ca/bags-gear/kanken');
assert.equal(b.title, 'Kånken');
assert.equal(b.price, 'CA$110');
assert.equal(b.notes, 'The classic 16 litre backpack.');
assert.equal(b.image, 'https://www.fjallraven.com/img/kanken.jpg');
assert.equal(b.source, 'web');

assert.equal(canonicalProductUrl('https://www.amazon.ca/Shoei-RF-1400/dp/B08XYZ1234/ref=sr_1_1?keywords=x'), 'https://www.amazon.ca/dp/B08XYZ1234');
assert.equal(canonicalProductUrl('fjallraven.com/kanken'), 'https://fjallraven.com/kanken');
assert.equal(canonicalProductUrl('not a link'), null);
console.log('lookup tests passed');
