import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ArrowUpRight, ChartNoAxesCombined, ClipboardList, Eye, EyeOff, Grid2X2, Store, LayoutDashboard, LogOut, Menu, Package, PanelLeftClose, PanelLeftOpen, Settings as SettingsIcon, ShoppingBag, Tag, Users, Warehouse, X } from "lucide-react";
import { CategoryManager } from "./Catalogue";
import { StorefrontEditor } from "./StorefrontEditor";
import { Dashboard } from "./Dashboard";
import { Customers, CustomerDetail, Orders, OrderDetail, Products, ProductEditor } from "./Records";
import { Discounts, Inventory, Settings } from "./Operations";
import { isLiveAdmin, isLocalStaging, services } from "./services";
import { adminRequest, adminSessionEnded } from "./live-services";
import { ErrorText, Heading } from "./ui";
import { ToastContext } from "./ui-state";
import { AuditLogs } from "./AuditLogs";
import { PasswordLogin } from "./PasswordLogin";
import { LoginLayout } from "./LoginLayout";
import { UserManagement } from "./UserManagement";
import { AdminProfileContext, type AdminProfile, type AdminRole } from "./auth-profile";
import "./admin.css";

const links = [
  ["Overview", "", LayoutDashboard], ["Orders", "/orders", ShoppingBag], ["Products", "/products", Package],
  ["Categories", "/categories", Grid2X2], ["Inventory", "/inventory", Warehouse], ["Customers", "/customers", Users], ["Discounts", "/discounts", Tag],
  ["Storefront", "/storefront", Store], ["Analytics", "/analytics", ChartNoAxesCombined], ["Settings", "/settings", SettingsIcon],
  ...(isLiveAdmin ? [["Audit logs", "/audit", ClipboardList] as const, ["Users", "/users", Users] as const] : []),
] as const;
const ownerSections = ["/settings", "/audit", "/users"];
const staffSections = ["/orders", "/products", "/inventory"];
function allowedSection(role: AdminRole, section: string) {
  if (ownerSections.includes(section)) return role === "OWNER";
  return role !== "STAFF" || staffSections.includes(section);
}
const demoSession = "bhuvamart-admin-demo";

function StagingLogin() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  return <LoginLayout title="Local staging access" description="Enter your local access key to sign in.">
    <form className="ad-login-form ad-stack" method="post" onSubmit={async event => {
      event.preventDefault();
      if (pending) return;
      const form = event.currentTarget;
      const key = new FormData(form).get("key");
      form.reset();
      setPending(true);
      setError("");
      try {
        const result = await fetch("/api/local/session", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }),
        });
        const body = await result.json();
        if (result.ok && body.success === true) window.location.replace("/admin");
        else setError(body.error?.message || "Local staging sign-in failed.");
      } catch {
        setError("The local staging gateway is unavailable.");
      } finally {
        setPending(false);
      }
    }}>
      <label className="ad-field"><span>Local access key</span><input name="key" type="password" autoComplete="off" required /></label>
      <ErrorText message={error} />
      <button className="ad-primary" disabled={pending}>{pending ? "Checking access…" : "Sign in to staging"}</button>
    </form>
  </LoginLayout>;
}

function Login({ enter }: { enter: () => void }) {
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  return <LoginLayout title="Administrator access" description="Sign in to the BhuvaMart demo dashboard.">
    <form className="ad-login-form ad-stack" method="post" onSubmit={async event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      setError("");
      if (fields.get("username") !== "demo" || fields.get("password") !== "bhuvamart-demo") {
        setError("The demo username or password is incorrect.");
        return;
      }
      const result = await services.auth.enterDemo();
      if (result.ok === false) return setError(result.error.message);
      enter();
    }}>
      <label className="ad-field"><span>Username</span><input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required /></label>
      <div className="ad-field">
        <label htmlFor="admin-demo-password">Password</label>
        <div className="ad-signin-password">
          <input id="admin-demo-password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required />
          <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(value => !value)}>
            {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>
      <ErrorText message={error} />
      <button className="ad-primary" type="submit">Sign in</button>
    </form>
    <p className="ad-signin-demo">Demo username <code>demo</code> · Password <code>bhuvamart-demo</code></p>
  </LoginLayout>;
}

function Shell({ signOut, profile, children }: { signOut: () => void; profile: AdminProfile | null; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const main = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const segments = pathname.split("/").filter(Boolean);
  const home = profile?.role === "STAFF" ? "/admin/orders" : "/admin";
  const section = links.find(([, path]) => path === (segments[1] ? "/" + segments[1] : ""))?.[0] ?? "Page";
  useEffect(() => {
    main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    if (drawer && !dialog.current?.open) dialog.current?.showModal();
    if (!drawer && dialog.current?.open) dialog.current.close();
  }, [drawer]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  function sidebar(mobile = false) {
    return <>
      <div className="ad-brand"><Link to={home} onClick={() => setDrawer(false)} aria-label="BhuvaMart overview"><strong>{collapsed && !mobile ? "B" : "BhuvaMart"}</strong>{(!collapsed || mobile) && <span>Store management</span>}</Link>{mobile && <button aria-label="Close navigation" onClick={() => setDrawer(false)} autoFocus><X size={20}/></button>}</div>
      <nav aria-label="Admin navigation">{links.filter(([, path]) => path !== "/users" && (!profile || allowedSection(profile.role, path))).map(([label, path, Icon]) => <NavLink end={!path} key={label} to={"/admin" + path} title={label} aria-label={label} onClick={() => setDrawer(false)}><Icon size={20}/>{(!collapsed || mobile) && <span>{label}</span>}</NavLink>)}</nav>
      <div className="ad-owner"><span className="ad-avatar">B</span>{(!collapsed || mobile) && <div title={profile?.email}>{profile?.email ?? "Demo administrator"}<small>{profile?.role ?? "OWNER"}</small></div>}<button onClick={signOut} title="Logout" aria-label="Logout"><LogOut size={17}/></button></div>
    </>;
  }
  return <ToastContext.Provider value={setToast}><div className={"ad ad-shell" + (collapsed ? " ad-collapsed" : "")}>
    <a href="#admin-main" className="ad-skip">Skip to content</a><aside className="ad-sidebar">{sidebar()}</aside>
    <dialog ref={dialog} id="admin-drawer" className="ad-drawer" aria-label="Admin menu" onCancel={() => setDrawer(false)} onClick={event => { if (event.target === dialog.current) setDrawer(false); }}><div className="ad-drawer-content">{sidebar(true)}</div></dialog>
    <div className="ad-workspace"><header className="ad-top"><div className="ad-actions">
      <button className="ad-collapse" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={() => setCollapsed(value => !value)}>{collapsed ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}</button>
      <button className="ad-menu" aria-label="Open navigation" aria-expanded={drawer} aria-controls="admin-drawer" onClick={() => setDrawer(true)}><Menu size={20}/></button>
      <nav aria-label="Breadcrumb" className="ad-crumb"><Link to={home}>Store management</Link><span> / </span>{segments.length > 2 ? <><Link to={"/admin/" + segments[1]}>{section}</Link><span> / </span><span aria-current="page">{segments[2] === "new" ? "Add product" : segments[3] === "edit" ? "Edit product" : "Details"}</span></> : <span aria-current="page">{section}</span>}</nav>
      </div><div className="ad-actions">{!isLiveAdmin && <span className="ad-demo">Demo mode</span>}{isLocalStaging && <span className="ad-demo">Local staging</span>}<a className="ad-button ad-storefront" href="/">View storefront <ArrowUpRight size={15}/></a><button className="ad-logout" onClick={signOut}><LogOut size={17} aria-hidden="true"/>Logout</button></div></header>
      <main className="ad-main" id="admin-main" ref={main} tabIndex={-1}>{children}</main>
    </div><div className="ad-toast" role="status">{toast}</div></div></ToastContext.Provider>;
}
function AdminRoutes() {
  const [session, setSession] = useState(true);
  const [checking, setChecking] = useState(false);
  const [profile, setProfile] = useState<AdminProfile | null>({ id: "public-admin", email: "Store manager", role: "OWNER", active: true, revision: 1, openAccess: true });
  const [expired, setExpired] = useState(false);
  const enter = useCallback((user: AdminProfile) => {
    setProfile(user);
    setSession(true);
    setExpired(false);
  }, []);
  useEffect(() => {
    if (profile?.openAccess || !isLiveAdmin || !session) return;
    function endSession() {
      setProfile(null);
      setSession(false);
      setExpired(true);
    }
    window.addEventListener(adminSessionEnded, endSession);
    return () => window.removeEventListener(adminSessionEnded, endSession);
  }, [session, profile?.openAccess]);
  const [authError, setAuthError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!isLiveAdmin || profile?.openAccess) return;
    let active = true;
    void adminRequest<AdminProfile>("adminSession").then(result => {
      if (!active) return;
      if (result.ok) enter(result.data);
      else setSession(false);
      setAuthError(result.ok === false && result.error.code !== "unauthenticated" ? result.error.message : "");
      setChecking(false);
    });
    return () => { active = false; };
  }, [attempt, enter, profile?.openAccess]);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (checking) return <main className="ad-login ad" role="status">Checking administrator access…</main>;
  if (authError) return <main className="ad-login ad"><section className="ad-panel"><ErrorText message={authError}/>
    <button onClick={() => { setChecking(true); setAttempt(value => value + 1); }}>Retry</button></section></main>;
  if (pathname.replace(/\/$/, "") === "/admin/login") {
    if (session) return <Navigate to={profile?.role === "STAFF" ? "/admin/orders" : "/admin"} replace/>;
    if (isLocalStaging) return <StagingLogin />;
    if (isLiveAdmin) return <PasswordLogin enter={enter} expired={expired}/>;
    return <Login enter={() => {
      if (import.meta.env.DEV && !isLiveAdmin) {
        sessionStorage.setItem(demoSession, "1");
        setSession(true);
        navigate("/admin", { replace: true });
      }
    }}/>;
  }
  if (!session) return <Navigate to="/admin/login" replace/>;
  const segment = pathname.split("/").filter(Boolean)[1];
  let section = segment?.toLowerCase();
  if (section?.includes("%")) {
    try { section = decodeURIComponent(section).toLowerCase(); } catch { section = "unauthorized"; }
  }
  if (!section && profile?.role === "STAFF") return <Navigate to="/admin/orders" replace/>;
  const forbidden = profile && section && section !== "unauthorized" && !allowedSection(profile.role, "/" + section);
  const unauthorized = <Heading title="Access denied" description="Your role does not allow access to this page.">
    <Link to={profile?.role === "STAFF" ? "/admin/orders" : "/admin"}>Back to dashboard</Link>
  </Heading>;
  return <AdminProfileContext.Provider value={profile}><Shell profile={profile} signOut={async () => {
    const result = await services.auth.signOut();
    if (!result.ok) { setAuthError(result.error.message); return; }
    sessionStorage.removeItem(demoSession);
    setProfile(null);
    setExpired(false);
    setSession(false);
    if (profile?.openAccess) window.location.replace("/");
    else navigate("/admin/login", { replace: true });
  }}>
    {forbidden ? <Navigate to="/admin/unauthorized" replace/> : <Routes>
      <Route path="/admin" element={<Dashboard/>}/><Route path="/admin/orders" element={<Orders/>}/><Route path="/admin/orders/:id" element={<OrderDetail/>}/>
      <Route path="/admin/products" element={<Products/>}/><Route path="/admin/products/new" element={<ProductEditor create/>}/><Route path="/admin/products/:id/edit" element={<ProductEditor/>}/>
      <Route path="/admin/categories" element={<><Heading title="Categories" /><CategoryManager /></>} />
      <Route path="/admin/storefront" element={<StorefrontEditor />} />
      <Route path="/admin/inventory" element={<Inventory/>}/><Route path="/admin/customers" element={<Customers/>}/><Route path="/admin/customers/:id" element={<CustomerDetail/>}/>
      <Route path="/admin/discounts" element={<Discounts/>}/><Route path="/admin/analytics" element={<Dashboard key="analytics" analytics/>}/><Route path="/admin/settings" element={<Settings/>}/>
      {isLiveAdmin && <Route path="/admin/audit" element={<AuditLogs />} />}
      {isLiveAdmin && <Route path="/admin/users" element={<UserManagement />} />}
      <Route path="/admin/unauthorized" element={unauthorized}/>
      <Route path="*" element={<Heading title="Page not found"><Link to="/admin">Back to overview</Link></Heading>}/>
    </Routes>}
  </Shell></AdminProfileContext.Provider>;
}
export default function AdminApp() {
  return <BrowserRouter><AdminRoutes/></BrowserRouter>;
}
