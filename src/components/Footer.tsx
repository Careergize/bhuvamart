import { Link } from "react-router-dom";
import {
  ShieldCheck,
  Truck,
  RotateCcw,
  BadgeCheck,
} from "lucide-react";
import { liveStorefrontEnabled, useCatalogue } from "../commerce/useCatalogue";
import { useCart } from "../context/useCart";

export function Footer() {
  const { data, categories } = useCatalogue();
  const { setSelectedCategory } = useCart();

  const handleCategoryNav = (cat: string) => {
    setSelectedCategory(cat);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (liveStorefrontEnabled) return <footer className="border-t border-[#D9E8DF] bg-[#F7FBF8] px-6 py-10 text-sm text-[#365B55]">
    <div className="mx-auto grid max-w-7xl gap-6 sm:grid-cols-3">
      <div className="space-y-3">
        <Link to="/"><img className="w-40" src={data?.settings.logo || "/bhuvamart-logo.png"} alt={data?.settings.name || "BhuvaMart"} /></Link>
        {data?.storefront?.footer && <p>{data.storefront.footer}</p>}
        {data?.settings.email && <a className="block" href={`mailto:${data.settings.email}`}>{data.settings.email}</a>}
        {data?.settings.phone && <a className="block" href={`tel:${data.settings.phone}`}>{data.settings.phone}</a>}
      </div>
      <div className="space-y-2">
        {categories.slice(1).map(category => <Link key={category} className="block" to="/" onClick={() => handleCategoryNav(category)}>{category}</Link>)}
        {data?.storefront?.social.map(link => <a key={link.url} className="block" href={link.url}>{link.label}</a>)}
      </div>
      <div className="space-y-3 whitespace-pre-line">
        {data?.settings.delivery && <p>{data.settings.delivery}</p>}
        {data?.settings.returns && <p>{data.settings.returns}</p>}
        {data?.settings.privacy && <p>{data.settings.privacy}</p>}
      </div>
    </div>
  </footer>;

  return (
    <footer className="hidden md:block border-t border-[#D9E8DF] bg-[#F7FBF8] text-[#365B55]">
      {/* Top Banner section */}
      <div className="border-b border-[#D9E8DF] bg-white/60 py-8 px-4 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E5F4ED] text-[#00545B] shadow-2xs">
                <Truck size={20} />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#102F32]">Free Express Delivery</h4>
                <p className="mt-1 text-xs text-[#58736B]">
                  Zero shipping charges across all delivery zones.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E5F4ED] text-[#00545B] shadow-2xs">
                <BadgeCheck size={20} />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#102F32]">Curated Quality</h4>
                <p className="mt-1 text-xs text-[#58736B]">
                  Direct sourcing and authentic manufacturer warranties.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E5F4ED] text-[#00545B] shadow-2xs">
                <RotateCcw size={20} />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#102F32]">7-Day Easy Returns</h4>
                <p className="mt-1 text-xs text-[#58736B]">
                  Instant refunds and doorstep pickup without hassle.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#E5F4ED] text-[#00545B] shadow-2xs">
                <ShieldCheck size={20} />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#102F32]">Secure Payments</h4>
                <p className="mt-1 text-xs text-[#58736B]">
                  Cash on Delivery & encrypted 256-bit online checkouts.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Footer Links */}
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5">
          {/* Col 1: Brand */}
          <div className="lg:col-span-2">
            <Link to="/" className="flex items-center gap-1.5">
              <img src="/bhuvamart-logo.png" alt="Bhuvamart.com" width="2160" height="723" className="h-auto w-40 shrink-0 object-contain lg:w-48" />
            </Link>
            <p className="mt-3 text-xs text-slate-500 leading-relaxed max-w-sm">
              Bhuvamart is a modern digital storefront bringing you high-quality
              wardrobe staples, functional home living, and engineered audio gear.
            </p>


          </div>

          {/* Col 2: Categories */}
          <div>
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Departments
            </h5>
            <ul className="mt-3 space-y-2 text-xs text-slate-600">
              <li>
                <button
                  onClick={() => handleCategoryNav("Women's Wear")}
                  className="hover:text-slate-900"
                >
                  Women's Wear
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryNav("Men's Wear")}
                  className="hover:text-slate-900"
                >
                  Men's Wear
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryNav("Footwear")}
                  className="hover:text-slate-900"
                >
                  Footwear
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryNav("Accessories")}
                  className="hover:text-slate-900"
                >
                  Accessories
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryNav("Home & Living")}
                  className="hover:text-slate-900"
                >
                  Home & Living
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryNav("Tech & Audio")}
                  className="hover:text-slate-900"
                >
                  Tech & Audio
                </button>
              </li>
              <li>
                <button
                  onClick={() => handleCategoryNav("Beauty & Wellness")}
                  className="hover:text-slate-900"
                >
                  Beauty & Wellness
                </button>
              </li>
            </ul>
          </div>

          {/* Col 3: Company */}
          <div>
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Company
            </h5>
            <ul className="mt-3 space-y-2 text-xs text-slate-600">
              <li>
                <Link to="/" className="hover:text-slate-900">
                  About Us
                </Link>
              </li>
              <li>
                <Link to="/" className="hover:text-slate-900">
                  Careers
                </Link>
              </li>
              <li>
                <Link to="/" className="hover:text-slate-900">
                  Become a Partner
                </Link>
              </li>
              <li>
                <Link to="/" className="hover:text-slate-900">
                  Sustainability
                </Link>
              </li>
              <li>
                <Link to="/" className="hover:text-slate-900">
                  Press & Media
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Help & Legal */}
          <div>
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-900">
              Help & Support
            </h5>
            <ul className="mt-3 space-y-2 text-xs text-slate-600">
              <li>
                <Link to="/profile" className="hover:text-slate-900">
                  My Profile & Account
                </Link>
              </li>
              <li>
                <Link to="/orders" className="hover:text-slate-900">
                  Shipping & Tracking
                </Link>
              </li>
              <li>
                <Link to="/" className="hover:text-slate-900">
                  Returns & Exchanges
                </Link>
              </li>
              <li>
                <Link to="/" className="hover:text-slate-900">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/" className="hover:text-slate-900">
                  Terms of Service
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom copyright */}
        <div className="mt-10 border-t border-slate-100 pt-6 text-center text-xs text-slate-400">
          <p>© 2026 Bhuvamart. Modern Living & Contemporary Goods.</p>
          <p className="mt-2">Powered by <span className="font-semibold text-[#00545B]">Careergize</span></p>
        </div>
      </div>
    </footer>
  );
}
