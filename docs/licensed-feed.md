# Licensed catalog feed

Import a JSON array of variants using `npm run import-feed -w backend -- path/to/catalog.json`. The importer validates the whole input shape before processing. Each variant and its listings are imported in a database transaction. Stable identifiers allow repeat imports. A listing that is already assigned to a different variant requires operator review.

Each variant supplies `productId`, `variantId`, `brandId`, `categoryId`, `title`, `identity` and `listings`. Optional keys include `subtitle`, `image` (HTTPS) and `specs` (string values).

Both the variant and each listing independently supply identity evidence. `identity` requires `brand`, `category`, and `condition` (`new`, `used` or `refurbished`). Set `model`, `mpn` and `gtin` where available. Include variant fields `storage`, `ram`, `colour`, `size`, `quantity`, `region` and `warrantyType` wherever applicable. Use one canonical spelling and unit system across your feeds.

Listings require `externalId`, `url`, `verified`, `price`, `shipping`, `stock`, `checkedAt`, `expiresAt` and `identity`. Use UTC ISO timestamps. Use null for unknown shipping and zero only if confirmed free. Use `in_stock`, `out_of_stock` or `unknown` for stock. For Amazon and Flipkart URLs with an embedded identifier, `externalId` must match it. An omitted `trackingAllowed` defaults to false. Set it true only when your source license permits retaining observations. Delete expired source records and snapshots according to the actual provider agreement.

Optional listing fields are `fees`, `mrp`, and `offers`. Each offer requires a stable `id`, `label`, `verified`, `kind` and `amount`. Offer kinds are `instant`, `cashback`, `exchange`, and `emi`. Offer conditions include `minimum`, `maximum`, `expiresAt`, `code`, `bank`, `method`, `membership`, `firstOrder`, `conditional`, `stackable`, and `exclusiveGroup`. Store all prices and monetary thresholds in integer paise. Mark an offer stackable only when the applicable terms explicitly permit stacking.

