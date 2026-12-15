import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { CartProvider } from "./context/CartContext";
import { Navbar } from "./components/Navbar";
import { CategoryBar } from "./components/CategoryBar";
import { Footer } from "./components/Footer";
import { HomePage } from "./pages/HomePage";
import { ProductDetailsPage } from "./pages/ProductDetailsPage";
import { TermsPage } from "./pages/TermsPage";
import { CartPage } from "./pages/CartPage";
import { CheckoutPage } from "./pages/CheckoutPage";
import { OrderSuccessPage } from "./pages/OrderSuccessPage";
import { OrdersPage } from "./pages/OrdersPage";
import { WishlistPage } from "./pages/WishlistPage";
import { ProfilePage } from "./pages/ProfilePage";
import { MobileBottomNav } from "./components/MobileBottomNav";
import { WhatsAppEnquiry } from "./components/WhatsAppEnquiry";
import { StagingCatalogue } from "./commerce/StagingCatalogue";
import { liveStorefrontEnabled } from "./commerce/useCatalogue";
import { LiveCheckout, LiveOrderConfirmation } from "./commerce/LiveCheckout";
import { MarketingTracking } from "./commerce/MarketingTracking";

function GuestAccount() {
  return <section className="mx-auto max-w-7xl p-6"><h1>Guest checkout</h1>
    <p>Use the order reference from your confirmation when contacting the store.</p>
    <a href="/">Continue shopping</a>
  </section>;
}

const AdminApp = import.meta.env.VITE_ENABLE_LIVE_ADMIN === "true" ||
  (import.meta.env.DEV && import.meta.env.VITE_ENABLE_ADMIN_PREVIEW === "true")
  ? lazy(() => import("./admin/AdminApp"))
  : null;

// Helper component to scroll page to top on route change
function ScrollToTop() {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

// Layout wrapper for all pages
function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7FBF8] font-sans antialiased text-[#102F32]">
      <Navbar />
      <CategoryBar />
      <main className="flex-1 pb-16 md:pb-0">{children}</main>
      <Footer />
      <MobileBottomNav />
      <WhatsAppEnquiry />
    </div>
  );
}

export function App() {
  const isLoginAlias = /^\/login\/?$/i.test(window.location.pathname);

  useEffect(() => {
    if (isLoginAlias) window.location.replace("/admin/login");
  }, [isLoginAlias]);

  useEffect(() => {
    const loader = document.getElementById("startup-loader");
    if (!loader) return;
    const frame = requestAnimationFrame(() => {
      loader.classList.add("is-ready");
    });
    const timeout = window.setTimeout(() => loader.remove(), 300);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, []);

  if (isLoginAlias) return null;

  if (/^\/admin(?:\/|$)/i.test(window.location.pathname)) {
    return AdminApp ? (
      <Suspense fallback={<main role="status">Loading administration…</main>}>
        <AdminApp />
      </Suspense>
    ) : <main><h1>Administration unavailable</h1><a href="/">Return to storefront</a></main>;
  }

  return (
    <CartProvider>
      <BrowserRouter>
        <ScrollToTop />
        <StagingCatalogue><MarketingTracking /><Layout>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/product/:id" element={<ProductDetailsPage />} />
            <Route path="/terms-and-conditions" element={<TermsPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/checkout" element={liveStorefrontEnabled ? <LiveCheckout /> : <CheckoutPage />} />
            <Route path="/order-success" element={liveStorefrontEnabled ? <LiveOrderConfirmation /> : <OrderSuccessPage />} />
            <Route path="/orders" element={liveStorefrontEnabled ? <GuestAccount /> : <OrdersPage />} />
            <Route path="/wishlist" element={<WishlistPage />} />
            <Route path="/profile" element={liveStorefrontEnabled ? <GuestAccount /> : <ProfilePage />} />
            {/* Fallback route */}
            <Route path="*" element={<HomePage />} />
          </Routes>
        </Layout></StagingCatalogue>
      </BrowserRouter>
    </CartProvider>
  );
}

export default App;
