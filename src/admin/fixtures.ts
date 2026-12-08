import { blankProduct, now, relativeDay, type Coupon, type Movement, type Order, type Product, type Fulfilment } from "./model";

const catalogue = [
  { name: "Everyday Canvas Tote", category: "Accessories", price: 490, stock: 23 },
  { name: "Ribbed Cotton Tee", category: "Apparel", price: 690, stock: 4 },
  { name: "Stoneware Coffee Mug", category: "Home", price: 390, stock: 18 },
  { name: "Linen Table Runner", category: "Home", price: 790, stock: 0 },
  { name: "Weekend Travel Pouch", category: "Accessories", price: 590, stock: 31 },
];
export const demoProducts: Product[] = catalogue.map((product, index) => ({
  ...blankProduct(), ...product, id: "p" + (index + 1), sku: "BM-10" + (index + 1),
  slug: product.name.toLowerCase().replaceAll(" ", "-"), mrp: product.price + 200,
  summary: "A practical piece for everyday use.", description: "Part of the BhuvaMart demo collection.",
  status: index === 4 ? "Draft" : "Active", updated: now(), reserved: index === 0 ? 2 : 0,
}));
const names = ["Aarav Vale", "Meera Wren", "Dev Linden", "Isha Finch", "Riya Moss", "Kabir Ash", "Naina Reed", "Vihaan Brook"];
const cycle: Fulfilment[] = ["Pending", "Shipped", "Delivered", "Delivered", "Confirmed", "Delivered", "Packed", "Delivered", "Cancelled", "Delivered", "Returned", "Delivered", "Pending"];
const workflow: Fulfilment[] = ["Pending", "Confirmed", "Packed", "Shipped", "Delivered"];
export const demoOrders: Order[] = Array.from({ length: 50 }, (_, index) => {
  const product = demoProducts[index % demoProducts.length];
  const customerIndex = index % names.length;
  const fulfilment = cycle[index % cycle.length];
  const date = relativeDay(-Math.floor(index * 29 / 49));
  const history = workflow.includes(fulfilment) ? workflow.slice(0, workflow.indexOf(fulfilment) + 1)
    : fulfilment === "Cancelled" ? ["Pending", fulfilment] as Fulfilment[] : [...workflow, fulfilment];
  return {
    id: "BM-" + String(50 - index).padStart(4, "0"), date,
    customer: { id: "c" + customerIndex, name: names[customerIndex], email: "customer" + (customerIndex + 1) + "@example.invalid", phone: "+91 00000 0000" + customerIndex },
    address: "Demo address " + (customerIndex + 1) + ", Sample District, India",
    items: [{ productId: product.id, name: product.name, quantity: index % 4 === 1 ? 2 : 1, price: product.price }],
    shipping: index % 3 ? 49 : 0, method: index % 3 ? "COD" : "Online",
    payment: fulfilment === "Returned" ? "Refunded" : fulfilment === "Delivered" || (index % 3 === 0 && index % 4 === 0 && fulfilment !== "Cancelled") ? "Paid" : fulfilment === "Cancelled" ? "Failed" : "Pending",
    fulfilment, notes: "", tracking: ["Shipped", "Delivered"].includes(fulfilment) ? "DEMO" + (50 - index) : "",
    courier: ["Shipped", "Delivered"].includes(fulfilment) ? "Demo Parcel" : "",
    timeline: history.map((status, step) => ({ status, date: date + "T08:" + String(step).padStart(2, "0") + ":00" })),
  };
});
export const demoMovements: Movement[] = [{ id: "m1", productId: "p1", change: 10, reason: "Restock", notes: "Initial demo receipt", date: now() }];
export const demoCoupons: Coupon[] = [{ id: "d1", code: "WELCOME10", kind: "Percentage", value: 10, minimum: 499, maximum: 200, start: relativeDay(-10), end: relativeDay(30), limit: 100, active: true }];
