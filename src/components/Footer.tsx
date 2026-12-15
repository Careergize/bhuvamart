import { Link } from "react-router-dom";
import { ArrowUpRight, ArrowUp, Mail, Phone, ShoppingBag, Heart, Package } from "lucide-react";
import { useCatalogue } from "../commerce/useCatalogue";
import { useCart } from "../context/useCart";

const copyrightYear = new Date().getFullYear();

export function Footer() {
  const { data, categories } = useCatalogue();
  const { setSelectedCategory } = useCart();
  const storeName = data?.settings.name || "BhuvaMart";
  const linkClass = "inline-flex min-h-9 items-center gap-2 text-sm text-[#58736B] transition-colors hover:text-[#00545B] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#00545B]";
  const policies = [
    { title: "Delivery", text: data?.settings.delivery },
    { title: "Returns", text: data?.settings.returns },
    { title: "Privacy", text: data?.settings.privacy },
  ].filter(policy => policy.text);

  return (
    <footer className="border-t border-[#D9E8DF] bg-[#F7FBF8] text-[#365B55]">
      <div className="mx-auto max-w-7xl px-5 pt-10 sm:px-6 sm:pt-14 lg:px-8">
        <div className="mb-10 flex flex-col gap-5 rounded-3xl bg-[#00545B] px-6 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-9 sm:py-8">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#BBDDD2]">A little more to love</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">Everyday finds. Fresh favourites.</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#D3E8E1]">Find your next favourite, right here at {storeName}.</p>
          </div>
          <Link to="/" onClick={() => { setSelectedCategory("All"); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-3 self-start rounded-full bg-white px-5 py-3 text-sm font-bold text-[#00545B] transition hover:bg-[#E5F4ED] sm:self-auto">
            Explore the collection <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-9 pb-10 lg:grid-cols-[1.5fr_1fr_1fr_1.2fr] lg:gap-10">
          <div className="col-span-2 lg:col-span-1">
            <Link to="/" aria-label={`${storeName} home`} className="inline-block">
              <img className="h-auto w-44 object-contain" src={data?.settings.logo || "/bhuvamart-logo.png"} alt={storeName} width="2160" height="723" />
            </Link>
            <p className="mt-4 max-w-sm whitespace-pre-line text-sm leading-7 text-[#58736B]">{data?.storefront?.footer || "Thoughtful finds for your wardrobe, your home, and your everyday. Discover something you'll love."}</p>
            {!!data?.storefront?.social.length && <div className="mt-4 flex flex-wrap gap-2">
              {data.storefront.social.map(link => <a key={link.url} href={link.url} className="inline-flex items-center gap-1 rounded-full border border-[#C8DDD2] px-3 py-2 text-xs font-semibold transition hover:border-[#00545B] hover:bg-white">{link.label}<ArrowUpRight size={13} aria-hidden="true" /></a>)}
            </div>}
          </div>

          <nav aria-label="Footer departments">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.15em] text-[#102F32]">Discover</h3>
            <ul className="space-y-1">
              {categories.filter(category => category !== "All").map(category => <li key={category}><Link to="/" onClick={() => { setSelectedCategory(category); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={linkClass}>{category}</Link></li>)}
              <li><Link to="/" onClick={() => { setSelectedCategory("All"); window.scrollTo({ top: 0, behavior: "smooth" }); }} className={linkClass}>Shop all <ArrowUpRight size={14} aria-hidden="true" /></Link></li>
            </ul>
          </nav>

          <nav aria-label="Footer shopping links">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.15em] text-[#102F32]">Your shopping</h3>
            <ul className="space-y-1">
              <li><Link to="/cart" className={linkClass}><ShoppingBag size={15} aria-hidden="true" />Your cart</Link></li>
              <li><Link to="/wishlist" className={linkClass}><Heart size={15} aria-hidden="true" />Saved favourites</Link></li>
              <li><Link to="/orders" className={linkClass}><Package size={15} aria-hidden="true" />Your orders</Link></li>
              <li><Link to="/profile" className={linkClass}>My account <ArrowUpRight size={14} aria-hidden="true" /></Link></li>
              <li><Link to="/terms-and-conditions" className={linkClass}>Terms &amp; Conditions</Link></li>
            </ul>
          </nav>

          <div className="col-span-2 lg:col-span-1">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.15em] text-[#102F32]">Here to help</h3>
            <p className="mb-3 text-sm leading-6 text-[#58736B]">Questions about your finds? Get in touch with our team.</p>
            {data?.settings.email && <a href={`mailto:${data.settings.email}`} className={`${linkClass} max-w-full`}><Mail className="shrink-0" size={16} aria-hidden="true" /><span className="break-all">{data.settings.email}</span></a>}
            {data?.settings.phone && <a href={`tel:${data.settings.phone}`} className={`${linkClass} flex`}><Phone className="shrink-0" size={16} aria-hidden="true" />{data.settings.phone}</a>}
            {!data?.settings.email && !data?.settings.phone && <Link to="/orders" className={linkClass}>View your order details <ArrowUpRight size={14} aria-hidden="true" /></Link>}
          </div>
        </div>

        {policies.length > 0 && <div className="grid gap-3 border-t border-[#D9E8DF] py-6 sm:grid-cols-3">
          {policies.map(policy => <details key={policy.title} className="self-start rounded-xl border border-[#D9E8DF] bg-white/70 px-4 py-3"><summary className="cursor-pointer text-sm font-semibold text-[#102F32]">{policy.title}</summary><p className="mt-3 whitespace-pre-line text-xs leading-6 text-[#58736B]">{policy.text}</p></details>)}
        </div>}

        <div className="flex flex-col gap-4 border-t border-[#D9E8DF] py-6 text-xs text-[#58736B] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><p>© {copyrightYear} {storeName}. All rights reserved.</p><p>Powered by <span className="font-semibold text-[#00545B]">Careergize</span></p></div>
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className="inline-flex min-h-9 items-center gap-2 self-start font-semibold text-[#00545B] transition hover:text-[#102F32] sm:self-auto">Back to top <ArrowUp size={15} aria-hidden="true" /></button>
        </div>
      </div>
    </footer>
  );
}
