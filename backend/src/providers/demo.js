const rows = [
  ['iphone-16', 'Apple iPhone 16', 'Apple', 'A3287', 'Smartphones', '128 GB · Black', 6299000, 6990000, '/demo/phone.jpg', { storage: '128 GB', colour: 'Black' }, { Display: '6.1-inch OLED', Chip: 'Apple A18' }],
  ['sony-xm5', 'Sony WH-1000XM5', 'Sony', 'WH-1000XM5', 'Audio', 'Wireless · Black', 2299000, 2999000, '/demo/headphones.jpg', { colour: 'Black' }, { Type: 'Over-ear', 'Noise cancellation': 'Active' }],
  ['macbook-air', 'Apple MacBook Air M4', 'Apple', 'MW123HN/A', 'Laptops', '13-inch · 16 GB / 256 GB', 8799000, 9990000, '/demo/laptop.jpg', { storage: '256 GB', ram: '16 GB', colour: 'Midnight' }, { Display: '13.6-inch Liquid Retina', Chip: 'Apple M4' }],
  ['galaxy-watch', 'Samsung Galaxy Watch7', 'Samsung', 'SM-L300', 'Wearables', '40 mm · Bluetooth', 1499900, 2999900, '/demo/watch.jpg', { size: '40 mm', colour: 'Green' }, { Connectivity: 'Bluetooth', Display: 'AMOLED' }]
]

export const demoProducts = rows.map(([id, title, brand, model, category, subtitle, price, mrp, image, variant, specs]) => {
  const identity = { brand, model, category, condition: 'new', region: 'IN', quantity: 1, ...variant }
  return {
    id, title, category, subtitle, image, identity, specs, demo: true,
    listings: ['Demo Store A', 'Demo Store B', 'Demo Store C'].map((retailer, index) => ({
      id: id + '-' + index, retailer, identity, price: price + index * 100000, mrp, shipping: index === 2 ? null : 0,
      stock: 'in_stock', verified: true, demo: true, checkedAt: null,
      url: id === 'iphone-16' && index === 0 ? 'https://www.apple.com/in/iphone-16/' : null,
      offers: index === 1 ? [{ id: 'sample-card', label: 'Example card discount', verified: true, kind: 'instant', amount: 150000, bank: 'HDFC', method: 'credit-card' }] : []
    }))
  }
})
