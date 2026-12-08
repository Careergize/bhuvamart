# BhuvaMart Sheets schema v2

[Database.gs](Database.gs) initializes and reconciles the private, merchant-owned workbook. The header preflight accepts exact version 2 headers or exact legacy prefixes for upgraded tables. It refuses unknown layouts before applying changes. A repeat run retains rows and identifiers.

| Worksheet | Headers in stored order |
| --- | --- |
| Products | product_id, sku, slug, name, short_description, description, category, mrp, selling_price, stock_quantity, image_urls, specifications, active, created_at, updated_at, publication, reserved, low_threshold, weight, dimensions, seo_title, seo_description, version, catalogue_details |
| Categories | category_id, name, slug, active, updated_at, parent_id, category_details |
| Orders | order_id, idempotency_key, customer_name, phone, email, address, city, state, pincode, subtotal, shipping_charge, total_amount, payment_method, payment_status, order_status, tracking_number, created_at, updated_at, request_hash, cod_purchase_approved, customer_id, coupon_id, discount, courier, notes, version |
| Order_Items | order_id, product_id, sku, product_name, quantity, unit_price, total_price |
| Customers | customer_id, name, phone, email, updated_at |
| Inventory_Logs | log_id, product_id, order_id, previous_stock, quantity_change, remaining_stock, reason, timestamp, notes |
| Discounts | coupon_id, code, kind, value, minimum, maximum, starts_on, expires_on, usage_limit, active, archived_at |
| Payments | payment_id, order_id, method, status, amount_paise, evidence, timestamp |
| Settings | store_name, support_email, support_phone, whatsapp_number, shipping_charge, free_shipping_threshold, cod_enabled, online_payment_enabled, store_status, order_email, cod_purchase_enabled, privacy_policy_url, shipping_policy_url, returns_policy_url, business_name, business_address, logo, delivery_text, shipping_enabled, pixel_id, ga4_id, maintenance, announcement, storefront_content |
| Admins | admin_id, email, active |
| Audit_Logs | event_id, action, status, timestamp, error_message, actor |
| System_Logs | event_id, action, status, timestamp |
| Order_Timeline | event_id, order_id, status, actor, timestamp |
| Write_Receipts | receipt_id, actor, action, request_hash, response, timestamp |
| Notification_Queue | notification_id, order_id, kind, status, attempts, timestamp |

Order item, inventory, payment and timeline references use the immutable order/product identifiers. Orders store a delivery snapshot and optionally a stable customer ID for normalized-phone matches, plus the applied coupon ID and discount. The low-stock notification kind uses the product ID in the queue reference column. Product images use HTTPS URLs separated by line breaks. Categories retain the product's legacy category name field. Draft products remain in the same table, with the legacy public `active` bit synchronized by admin writes.

Legacy monetary worksheet columns remain INR rupees. Payment events use integer paise, and quote and order calculations use paise. Timestamps are ISO strings stored as plain text. Coupon dates and reporting windows use Asia/Kolkata calendar days. Versions increment for stock and order mutations. A blank legacy version is treated as zero. Existing customer and timeline snapshots are derived from legacy order rows when the new relationship fields are absent.

Apps Script writes protected business records with explicit `stringValue` cells. Transactional mutations use the script lock and one Sheets API batch with stock movements and an order or write receipt. Never edit stock, statuses, IDs or discount redemption fields directly in the workbook. Such edits bypass validation, transactional locking, version checks and audit trails. Restrict editing to the merchant owner and approved workflows. Do not share customer, evidence, receipts or logs publicly. Store gateway and identity secrets in server properties and bindings, outside the workbook.

## Storefront catalogue extension

Run `setupDatabase` before using the extended editor against an existing workbook. The migration recognizes the previous Products and Categories headers, appends `Products.catalogue_details` and `Categories.parent_id`, and preserves existing rows, stock, references and field offsets. Take a workbook backup and verify the migration in the separate test spreadsheet before the approved production rollout.

`catalogue_details` is an optional JSON object written by the product editor. It carries category and subcategory IDs, demo video URL, material, grade, thickness, package contents, usage, care, warranty, benefits, featured status, `attributes [{name,value}]` and variant group and label. Each sellable variant is a separate product row with its own ID, SKU, price, stock and status. Regulated-product flags, supplier references, claims approval and review-source references live in the private workbook. Public reads expose approved review display data only.

The Settings singleton stores storefront banners and sections as validated JSON. Items have stable IDs and use an archived flag for archived banners. Existing entries without IDs receive deterministic legacy IDs until the next save. Write_Receipts, atomic order IDs and the UNCERTAIN_ORDER Script Property form the operation journal. Orders and inventory records are written in the same atomic batch as their commit evidence. No separate operations sheet is required.

The separate [admin authentication migration](../ADMIN_AUTHENTICATION.md) adds `Users`, `Sessions` and `AuditLogs` while preserving the commerce schema and legacy admin data.
