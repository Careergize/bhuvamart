# BhuvaMart Apps Script API contract

The gateway preserves the storefront's paise-based quotes and receipts and returns the dashboard's existing rupee-based view models. The version 2 database retains the established worksheet headers and appends the new fields listed in the [schema](GOOGLE_SHEETS_SCHEMA.md).

## Transport and errors

The same-origin Vercel gateway checks request size, content type and origin. It verifies email/password credentials using the verifier held by Apps Script, then Apps Script checks the active user record and creates the session. Protected calls forward the session hash in an HMAC-signed payload with a 90-second timestamp window and a single-use nonce. Apps Script validates the session and role before dispatch. The commerce gateway forwards only its public action allowlist. Raw GET health reports reachability. See [admin auth setup and operations](../ADMIN_AUTHENTICATION.md).

The Apps Script envelope is `{success,data,error,requestId,timestamp}`. Errors carry `{code,message}`. Apps Script uses application-level errors. The gateway maps validation, access, missing records, conflicts, throttling and temporary failures to HTTP 400/422, 401/403, 404, 409, 429 and 503 as applicable. Requests and responses use JSON. Private responses use `Cache-Control: no-store`. Cross-origin browser access is disabled. The redirect follow-up is GET-only to the allowlisted Google content origin, without the signed request body.

## Storefront operations

Call `GET /api/commerce?action=<action>` for reads and same-origin JSON POST for cart, coupon and checkout. JS clients use [the storefront API types](../src/commerce/api.ts).

The Phase 1 gateway returns 404 unless `BHUVAMART_ENABLE_COMMERCE=true`. The `order` action also requires `BHUVAMART_ENABLE_ORDER_SUBMISSION=true` at the gateway and the separate Apps Script order acceptance setting. Leave both gateway switches off during Phase 1.

| Action | Input | Data | Validation or domain errors |
| --- | --- | --- | --- |
| health | None | `{healthy}`; false when a write needs reconciliation | unavailable, retry |
| catalogue | None | Published product cards and safe settings | unavailable |
| product | Query `id` with product ID or slug | Published product details | not found |
| categories | None | Public category names and registered slugs | unavailable |
| settings | None | Public catalogue settings only | unavailable |
| quote | `items [{productId,quantity}], couponCode?` | Server quote, optional discount and signed token | invalid, stock, unavailable product, closed |
| coupon | Same as quote with coupon code required | Authoritative quote with validated discount | invalid, unavailable, stock, closed |
| order | UUID `key`, items, customer/delivery fields, quote `total` and `token`, optional `couponCode`, `paymentMethod:"cod"` | Committed receipt, generated order ID, pending payment, amount and items | invalid, price changed, stock, conflict, closed, rate limit, retry |

Quotes and receipts use INR paise. The backend checks publication, stock, shipping, coupon minimum/cap/dates/usage and quote integrity. Cancelled orders retain their coupon redemption for usage-limit accounting. Release the lock after the atomic write, with email dispatched separately. An identical order attempt returns its existing receipt even when new order acceptance has since been closed. On uncertainty, preserve the original submission and key.

## Admin operations

Call same-origin `POST /api/admin` with `{action,input}` using an email/password session. The public build flags do not grant authorization. Every commerce mutation requires a UUID `input.key`. Reuse it for retries with identical inputs. Conflicts from changed version require reloading the record. All operations can return authentication, validation, not-found, rate-limit, conflict or unavailable errors where applicable. Pagination accepts `page,size,search` with a maximum size of 100.

| Action | Input | Data and domain rules |
| --- | --- | --- |
| passwordLogin | `email,password` | Verified profile and HttpOnly session cookie. Invalid passwords, unknown emails and inactive accounts share a generic denial. |
| adminSession | Empty object | Verified profile with ID, email, role, active status and revision |
| logout | Empty object | Revokes the current session and clears its cookie |
| listUsers | Empty object | OWNER only. Current user profiles. |
| provisionUser | `email,role,active` | OWNER only. Adds an approved admin account. |
| issuePasswordReset | `id,revision` | OWNER only. Returns a single-use reset code with a 15-minute expiration. |
| resetPassword | `email,resetCode,password` | Consumes a valid code, updates the password and revokes sessions. |
| changePassword | `currentPassword,password` | Validates the current password, updates it and revokes sessions. |
| updateUser | `id,revision,role,active` | OWNER only. Updates role and activation and revokes affected sessions. |
| listSecurityAuditLogs | Optional `page,size,search` | OWNER only. Paged authentication and authorization events. |
| listAdminProducts, getAdminProduct | Page request, or `id` | Product page or editable record and version |
| createProduct, updateProduct | `product` | Saved product; validate SKU, slug, prices, quantities, status and HTTPS image URLs. Update requires current version |
| archiveProduct, publishProduct, duplicateProduct | `id`, publication `status` for publish | Saved record; duplicate creates a zero-stock draft; archive preserves order references |
| createCategory, updateCategory | `category {id?,name,slug,active,parentId?}` | Category record, unique slug |
| listOrders, exportOrders | Search/page options, fulfilment and payment filters | Filtered page or array; export capped at 1,000 rows |
| getOrder | `id` | Order, customer, item snapshots, tracking, notes, timeline and version |
| updateOrderStatus | `id, update {version,fulfilment,tracking,courier,notes}, restoreStock?` | Updated order; enforce transition matrix, tracking on shipment, automatic restoration on cancellation, explicit restock on return |
| updateTrackingDetails | `id, update {version,tracking,courier,notes}` | Updated order with unchanged fulfilment |
| getInventory, getInventoryLogs | Empty input or movement page request | Current product inventory with latest 250 movements, or a paged movement list |
| adjustStock | `productId,change,reason,notes` | Signed whole-unit movement; resultant stock must cover reservations |
| listCustomers, getCustomer | Page query, or `id` | Order-derived contact records, totals and order history |
| listCoupons | Empty object | Non-archived coupons |
| createCoupon, updateCoupon, archiveCoupon | `coupon`, or `id` for archive | Saved coupon or null. Unique code, valid dates, minimum, cap, positive value and usage limits |
| getDashboardMetrics, getSalesReport | `from,to` inclusive ISO dates, at most 366 days apart | INR rupee totals and day series, top products, recent orders, counts and distributions |
| getSettings, updateSettings | Empty input or `settings` | Safe settings and integration state or saved safe settings; online payments stay disabled |
| listAuditLogs | Optional `page,size,search` | Newest appended events first, returning ID, action, status, timestamp and actor. OWNER only. Includes committed writes and existing stored events. |
| recordCodPayment | `id,version,status,amountPaise,evidence` | Payment event; script opt-in required. Record actual collected/refunded funds using a unique evidence reference. Fully delivered COD orders can be marked paid. Collected returned orders can be marked refunded. A pending cancelled or returned COD order can be marked failed with zero paise and verified non-collection evidence |

Business definitions match the dashboard. Order value includes shipping and discounts and includes cancelled/returned orders as submitted demand. Confirmed revenue uses the current verified collection status of filtered orders, so refunds remove that value from the sale cohort. It excludes unpaid COD. This report is for operations and does not replace a settlement-date ledger. Top products exclude cancelled and returned orders. Low-stock counts use active products and available stock.

The remaining deployment acceptance steps and feature switches are in [Apps Script setup](LOCAL_SETUP.md).

## Storefront catalogue extension

`catalogue` includes `categories [{id?,name,slug,parentId?}]`, `bestsellers` and `newArrivals` as ordered arrays of product IDs. Bestsellers rank published SKUs by delivered units. New arrivals use recorded creation dates within 30 days. Published categories must have published products and an active parent if applicable. Existing category names remain readable from older product records. Public `catalogue` and `product` expose optional product details and SEO metadata. Stock is represented as availability in public responses.

`listAdminCategories` returns managed categories for the product editor. Product create/update accepts optional `product.details`. Older clients can omit it on updates to preserve the saved details. Admin publication checks supplier evidence and recorded approval for regulated products. The public response excludes supplier references, review sources and approval fields. Order, quote, stock and tracking identifiers remain product IDs.

## Request and response examples

For storefront gateway GETs use query parameters. For storefront gateway POSTs send the input object as the JSON body. For admin gateway calls put each input object below in `{"action":"ACTION","input":INPUT}`. For raw Apps Script business calls the gateway signs that input along with the action, clock and client metadata. Prefix administrator actions with `admin:` in the signed payload. The current public gateway supports the legacy action names listed first in the public table.

All successful data examples below are wrapped in this envelope. Large examples reference shared payloads following the tables.

```json
{"success":true,"data":{"healthy":true},"error":null,"requestId":"request-uuid","timestamp":"2026-12-07T08:00:00.000Z"}
```

```json
{"success":false,"data":null,"error":{"code":"STOCK","message":"Stock changed. Please update your cart."},"requestId":"request-uuid","timestamp":"2026-12-07T08:00:00.000Z"}
```

Use an actual fresh UUID where `key` is shown as `K`. Use the returned IDs instead of illustrative values `p1`, `c1`, `o1`, `b1`, and `d1`. Page responses use `{"items":[],"page":1,"size":20,"total":0}` with rows of the indicated type.

| Public action | Example input | Example response data |
| --- | --- | --- |
| Direct GET health | `?action=health` on the web app URL | `{"reachable":true}` |
| health | `{}` | `{"healthy":true}` |
| catalogue | `{}` | `{"products":[],"categories":[],"bestsellers":[],"newArrivals":[],"settings":{"name":"BhuvaMart","open":false,"cod":false},"storefront":{"banners":[],"sections":[]}}` |
| product | `{"identifier":"desk-pad"}` (gateway GET `id=desk-pad`) | Public Product example below |
| categories | `{}` | `[{"id":"c1","name":"Office","slug":"office","parentId":"","image":"","description":"","order":0,"navigation":true}]` |
| settings | `{}` | `{"name":"BhuvaMart","email":"","phone":"","whatsapp":"","open":false,"cod":false,"privacy":"","delivery":"","returns":"","announcement":"","deliveryText":"","logo":""}` |
| quote | `{"items":[{"productId":"p1","quantity":1}]}` | Quote example below |
| coupon | `{"items":[{"productId":"p1","quantity":1}],"couponCode":"SAVE10"}` | Quote fields plus `"couponCode":"SAVE10"` and e.g. `"discount":3500,"total":36500` |
| order | Order input below | Receipt fields below |
| listProducts | `{"page":1,"size":20,"search":"desk"}` | Page of Public Product |
| getProduct | `{"id":"desk-pad"}` | Public Product |
| listCategories | `{}` | Same array as `categories` |
| getPublicSettings | `{}` | Same object as `settings` |
| getStorefront | `{}` | `{"announcementText":"","announcementUrl":"","tagline":"","footer":"","social":[],"banners":[],"sections":[],"settings":{"name":"BhuvaMart","open":false,"cod":false}}` |
| listFeaturedProducts | `{"page":1,"size":20}` | Page of featured Public Product records |
| validateCart | Same as `quote` | Quote |
| validateCoupon | Same as `coupon` | Discounted quote |
| createOrder | Same as `order` | Receipt |

Public Product:
```json
{"id":"p1","sku":"PAD-1","slug":"desk-pad","name":"Desk pad","shortDescription":"","description":"","category":"Office","price":350,"mrp":500,"images":[],"specifications":"","available":true,"featured":true,"createdAt":"2026-12-07T08:00:00.000Z","weight":"","dimensions":"","seoTitle":"","seoDescription":""}
```

Quote:
```json
{"items":[{"productId":"p1","quantity":1,"sku":"PAD-1","name":"Desk pad","unitPrice":35000}],"subtotal":35000,"shipping":5000,"total":40000,"token":"REPLACE_WITH_SERVER_QUOTE_TOKEN"}
```

Order input:
```json
{"key":"2fabdf14-d70a-4cf7-a881-a06f37cec67a","items":[{"productId":"p1","quantity":1}],"customer":{"name":"Test buyer","phone":"9876543210","email":"buyer@example.invalid","address":"1 Test Road","city":"Kochi","state":"Kerala","pincode":"682001"},"paymentMethod":"cod","total":40000,"token":"REPLACE_WITH_SERVER_QUOTE_TOKEN"}
```

Receipt:
```json
{"orderId":"o1","paymentMethod":"cod","paymentStatus":"pending","codPurchase":false,"subtotal":35000,"shipping":5000,"total":40000,"items":[{"productId":"p1","quantity":1,"sku":"PAD-1","name":"Desk pad","unitPrice":35000}]}
```

| Admin action | Example input | Example response data |
| --- | --- | --- |
| adminSession | `{}` | `{"id":"u1","email":"owner@example.invalid","role":"OWNER","active":true,"revision":1}` |
| listAdminProducts | `{"page":1,"size":20}` | Page of Admin Product |
| getAdminProduct | `{"id":"p1"}` | Admin Product |
| createProduct | `{"key":"K","product":PRODUCT_INPUT}` | Admin Product |
| updateProduct | `{"key":"K","product":ADMIN_PRODUCT}` | Admin Product with incremented version |
| publishProduct | `{"key":"K","id":"p1","status":"Active"}` | Admin Product with status Active |
| archiveProduct | `{"key":"K","id":"p1"}` | Admin Product with status Archived |
| duplicateProduct | `{"key":"K","id":"p1"}` | Admin Product with fresh ID, SKU, slug and stock 0 |
| listAdminCategories | `{}` | Array of Admin Category |
| createCategory | `{"key":"K","category":{"name":"Office","slug":"office","active":true}}` | Admin Category |
| updateCategory | `{"key":"K","category":{"id":"c1","name":"Work","slug":"office","active":true}}` | Admin Category with name Work |
| archiveCategory | `{"key":"K","id":"c1"}` | Admin Category with active false and archived true |
| listOrders | `{"page":1,"size":20,"fulfilment":"Pending"}` | Page of Admin Order |
| exportOrders | `{"fulfilment":"Pending","payment":"Pending"}` | Array of Admin Order |
| getOrder | `{"id":"o1"}` | Admin Order |
| updateOrderStatus | `{"key":"K","id":"o1","update":{"version":1,"fulfilment":"Confirmed"}}` | Admin Order with updated fulfilment, timeline and version |
| updateTrackingDetails | `{"key":"K","id":"o1","update":{"version":2,"tracking":"TRACK001","courier":"Courier"}}` | Admin Order with updated tracking and version |
| recordCodPayment | `{"key":"K","id":"o1","version":6,"status":"Paid","amountPaise":40000,"evidence":"COD-SETTLEMENT-001"}` | E.g. `{"id":"pay1","orderId":"o1","status":"Paid","amountPaise":40000,"timestamp":"2026-12-07T08:00:00.000Z"}` |
| getInventory | `{}` | `{"products":[],"movements":[]}` with Admin Product and Movement records |
| adjustStock | `{"key":"K","productId":"p1","change":3,"reason":"Restock","notes":""}` | Movement |
| getInventoryLogs | `{"page":1,"size":20}` | Page of Movement |
| listCustomers | `{"page":1,"size":20}` | Page of Admin Customer |
| getCustomer | `{"id":"customer1"}` | Admin Customer |
| listCoupons | `{}` | Array of Coupon |
| createCoupon | `{"key":"K","coupon":COUPON_INPUT}` | Coupon with new ID |
| updateCoupon | `{"key":"K","coupon":COUPON}` | Updated Coupon |
| archiveCoupon | `{"key":"K","id":"d1"}` | `null` |
| getDashboardMetrics | `{"from":"2026-12-01","to":"2026-12-07"}` | Metrics |
| getSalesReport | `{"from":"2026-12-01","to":"2026-12-07"}` | Metrics |
| getSettings | `{}` | `{"settings":SETTINGS,"integrations":{"gateway":false,"tracking":false,"appsScript":true,"sheets":true,"lastSync":"2026-12-07T08:00:00.000Z","healthy":true}}` |
| updateSettings | `{"key":"K","settings":SETTINGS}` | SETTINGS |
| getStorefrontSettings / getStorefrontConfiguration | `{}` | Storefront Content |
| updateStorefrontSettings / updateStorefrontConfiguration | `{"key":"K","content":STOREFRONT_CONTENT}` | Saved Storefront Content |
| createBanner | `{"key":"K","banner":{"heading":"Office","image":"https://example.invalid/office.jpg","order":1,"active":true}}` | Banner with new ID |
| updateBanner | `{"key":"K","id":"b1","banner":{"heading":"Office collection"}}` | Updated Banner |
| archiveBanner | `{"key":"K","id":"b1"}` | Banner with active false and archived true |
| updateHomepageSections | `{"key":"K","sections":[{"type":"featured","heading":"Featured","productIds":["p1"],"order":1,"active":true}]}` | Saved Storefront Content with assigned section IDs |

Shared admin examples follow. Substitute the referenced object into the request.

```text
PRODUCT_INPUT
{"name":"Desk pad","slug":"desk-pad","sku":"PAD-1","category":"Office","summary":"","description":"","mrp":500,"price":350,"images":[],"stock":2,"threshold":1,"status":"Draft","specifications":"","weight":"","dimensions":"","seoTitle":"","seoDescription":"","details":{"attributes":[{"name":"Finish","value":"Matte"}],"featured":true}}

ADMIN_PRODUCT
PRODUCT_INPUT plus {"id":"p1","version":1,"reserved":0,"updated":"2026-12-07T08:00:00.000Z"}. Include all editable fields when updating a product.

Admin Category
{"id":"c1","name":"Office","slug":"office","active":true,"parentId":"","image":"","description":"","order":0,"navigation":true,"archived":false}

Admin Order
{"id":"o1","date":"2026-12-07T08:00:00.000Z","customer":{"id":"customer1","name":"Test buyer","phone":"9876543210","email":"buyer@example.invalid"},"address":"1 Test Road, Kochi, Kerala, 682001","items":[{"productId":"p1","name":"Desk pad","quantity":1,"price":350}],"shipping":50,"discount":0,"total":400,"method":"COD","payment":"Pending","fulfilment":"Pending","notes":"","tracking":"","courier":"","version":1,"timeline":[{"status":"Pending","date":"2026-12-07T08:00:00.000Z"}]}

Movement
{"id":"movement1","productId":"p1","change":3,"reason":"Restock","notes":"","date":"2026-12-07T08:00:00.000Z"}

Admin Customer
{"id":"customer1","name":"Test buyer","phone":"9876543210","email":"buyer@example.invalid","orders":[ADMIN_ORDER],"value":400,"lastOrder":"2026-12-07T08:00:00.000Z"}

COUPON_INPUT
{"code":"SAVE10","kind":"Percentage","value":10,"minimum":0,"maximum":100,"start":"2026-12-01","end":"2026-12-31","limit":20,"active":true}

COUPON
COUPON_INPUT plus {"id":"d1"}.

Metrics
{"value":400,"revenue":0,"count":1,"pending":1,"confirmed":0,"cancelled":0,"delivered":0,"average":400,"low":1,"active":1,"recent":[ADMIN_ORDER],"trend":[{"date":"2026-12-07","value":400,"revenue":0,"count":1}],"statuses":[{"label":"Pending","count":1}],"methods":[{"label":"COD","count":1}],"top":[{"name":"Desk pad","value":350,"quantity":1}]}

SETTINGS
{"storeName":"BhuvaMart","businessName":"","address":"","email":"","phone":"","whatsapp":"","logo":"","shippingPolicy":"","returnPolicy":"","privacyPolicy":"","shipping":49,"freeShipping":999,"delivery":"3–7 business days","shippingEnabled":true,"cod":false,"online":false,"pixel":"","ga4":"","maintenance":false,"accepting":false,"announcement":""}

STOREFRONT_CONTENT
{"announcementText":"","announcementActive":false,"announcementUrl":"","tagline":"Everyday goods","footer":"","social":[],"banners":[],"sections":[]}

Banner
{"id":"b1","heading":"Office","description":"","image":"https://example.invalid/office.jpg","mobileImage":"","buttonLabel":"","destination":"","order":1,"active":true}
```
