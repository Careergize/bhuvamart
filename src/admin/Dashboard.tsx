import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Field, Heading, Load, Panel, Table } from "./ui";
import { csv, useLoad } from "./ui-state";
import { money, orderTotal, readableDate, relativeDay, type Analytics, type Order } from "./model";
import { isLiveAdmin, services } from "./services";

const colors = ["#d2a04a", "#71968b", "#536f95", "#82a5a0", "#337652", "#bd7373", "#aca9a1"];
export function OrderTable({ orders, compact = false }: { orders: Order[]; compact?: boolean }) {
  const labels = compact ? ["Order ID", "Customer", "Amount", "Payment method", "Payment status", "Status"] : ["Order ID", "Order date", "Customer", "Total amount", "Payment method", "Payment status", "Fulfilment", "Actions"];
  return <Table headings={labels} empty={!orders.length}>{orders.map(order => <tr key={order.id}>
    <td><Link to={"/admin/orders/" + order.id}>#{order.id}</Link></td>{!compact && <td>{readableDate(order.date)}</td>}
    <td>{order.customer.name}</td><td>{money(orderTotal(order))}</td><td>{isLiveAdmin && order.method === "Online" ? "Razorpay" : order.method}</td>
    <td><Badge>{order.payment}</Badge></td><td><Badge>{order.fulfilment}</Badge></td>
    {!compact && <td><Link to={"/admin/orders/" + order.id}>{order.archivedAt ? "View / Restore" : "View / Edit"}<span className="sr-only"> #{order.id}</span></Link></td>}
  </tr>)}</Table>;
}
function Trend({ data, analytics }: { data: Analytics; analytics: boolean }) {
  if (!data.trend.length) return <p className="ad-empty">No orders in this period.</p>;
  const peak = Math.max(1, ...data.trend.map(point => point.value));
  const interval = Math.max(1, Math.ceil(peak / 4000)) * 1000;
  const ceiling = Math.ceil(peak / interval) * interval;
  const points = (key: "value" | "revenue") => data.trend.map((point, index) =>
    [54 + (data.trend.length === 1 ? 230 : index * 460 / (data.trend.length - 1)), 155 - point[key] * 126 / ceiling].join(","));
  const lines = points("value");
  return <div className="ad-chart"><svg viewBox="0 0 534 184" role="img" aria-label={analytics ? "Daily order value and confirmed revenue" : "Daily order value"}>
    {[0, 1, 2, 3, 4].map(step => <g key={step} transform={"translate(0," + (155 - step * 31.5) + ")"}>
      <line x1="54" x2="514" stroke="#dce5df"/><text x="46" y="4" textAnchor="end">{money(ceiling * step / 4)}</text>
    </g>)}
    <polygon points={lines[0].split(",")[0] + ",155 " + lines.join(" ") + " " + lines.at(-1)?.split(",")[0] + ",155"} fill="#e1eee6"/>
    <polyline points={lines.join(" ")} fill="none" stroke="#337652" strokeWidth="2.6"/>
    {analytics && <polyline points={points("revenue").join(" ")} fill="none" stroke="#bc812b" strokeWidth="2.6"/>}
    {data.trend.map((point, index) => <g key={point.date}>
      <circle cx={lines[index].split(",")[0]} cy={lines[index].split(",")[1]} r={data.trend.length === 1 ? 4 : 3} fill="#337652"><title>{readableDate(point.date)} · {money(point.value)} order value · {money(point.revenue)} confirmed · {point.count} orders</title></circle>
      {(index === 0 || index === data.trend.length - 1 || (index % Math.ceil(data.trend.length / 4) === 0 && index < data.trend.length - 2)) && <text x={lines[index].split(",")[0]} y="176" textAnchor="middle">{readableDate(point.date).split(" ").slice(0, 2).join(" ")}</text>}
    </g>)}
  </svg>{analytics && <p className="ad-chart-key"><span>● Order value</span><span>● Confirmed revenue</span></p>}</div>;
}
function Distribution({ data }: { data: Analytics }) {

  const segments = data.statuses.map((status, index) => {
    const earlier = data.statuses.slice(0, index).reduce((sum, item) => sum + item.count, 0);
    const percent = (count: number) => data.count ? count / data.count * 100 : 0;
    return { ...status, color: colors[index], start: percent(earlier), end: percent(earlier + status.count) };
  }).filter(status => status.count);
  return <div className="ad-distribution"><div className="ad-donut" style={{ background: segments.length ? "conic-gradient(" + segments.map(segment => segment.color + " " + segment.start + "% " + segment.end + "%").join(", ") + ")" : "#e7ece9" }}><div><strong>{data.count}</strong><span>Orders</span></div></div>
    <ul>{segments.map(segment => <li key={segment.label}><i style={{ background: segment.color }}/>{segment.label}<strong>{segment.count}</strong></li>)}</ul></div>;
}
export function Dashboard({ analytics = false }: { analytics?: boolean }) {
  const [period, setPeriod] = useState("30");
  const [from, setFrom] = useState(relativeDay(-29));
  const [to, setTo] = useState(relativeDay(0));
  const range = period === "custom" ? { from, to } : { from: relativeDay(1 - Number(period)), to: relativeDay(0) };
  const state = useLoad(() => services.analytics.get(range), range.from + "/" + range.to, isLiveAdmin ? 30000 : 0);
  return <>
    <Heading title={analytics ? "Analytics" : "Overview"} description={analytics ? "Track sales, order volume and payment activity." : "Here’s what’s happening with your store."}>
      <div className="ad-actions"><button onClick={state.refresh}>Refresh</button><select aria-label="Date range" value={period} onChange={event => setPeriod(event.target.value)}><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="custom">Custom range</option></select></div>
    </Heading>
    {period === "custom" && <div className="ad-actions ad-dates"><Field label="Start date"><input type="date" value={from} onChange={event => setFrom(event.target.value)}/></Field><Field label="End date"><input type="date" value={to} onChange={event => setTo(event.target.value)}/></Field></div>}
    <Load state={state}>{data => <>
      {analytics && <div className="ad-dates"><button onClick={() => csv("bhuvamart-analytics.csv", [["Date", "Order value", "Confirmed revenue", "Order volume", "Average order value"], ...data.trend.map(item => [item.date, item.value, item.revenue, item.count, item.value / item.count])])}>Export CSV</button></div>}
      <div className="ad-metrics">{[
        ["Total order value", money(data.value)], ["Total orders", data.count], ["Pending orders", data.pending], ["Low-stock products", data.low],
        ["Confirmed revenue", money(data.revenue)], ["Delivered orders", data.delivered], ["Average order value", money(data.average)], ["Active products", data.active],
      ].map(([label, value]) => <div className="ad-metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      <div className="ad-split"><Panel title="Sales overview"><Trend data={data} analytics={analytics}/></Panel><Panel title="Order status"><Distribution data={data}/></Panel></div>
      {!analytics && <Panel title="Recent orders" action={<Link to="/admin/orders">View all orders</Link>}><OrderTable orders={data.recent} compact/></Panel>}
      <div className="ad-split"><Panel title="Top-selling products"><Table headings={["Product", "Units sold", "Item value"]} empty={!data.top.length}>{data.top.map(item => <tr key={item.name}><td>{item.name}</td><td>{item.quantity}</td><td>{money(item.value)}</td></tr>)}</Table></Panel>
      {analytics ? <Panel title="Payment methods"><Table headings={["Method", "Orders"]}>{data.methods.map(item => <tr key={item.label}><td>{item.label}</td><td>{item.count}</td></tr>)}</Table></Panel> : <Panel title="Quick actions"><div className="ad-quick"><Link to="/admin/products/new">Add product</Link><Link to="/admin/inventory">Adjust stock</Link><Link to="/admin/discounts">Manage coupons</Link></div></Panel>}</div>
    </>}</Load>
  </>;
}


