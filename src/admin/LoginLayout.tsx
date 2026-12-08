import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";

export function LoginLayout({ title, description, children }: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="ad ad-signin" aria-labelledby="admin-login-title">
      <div className="ad-signin-frame">
        <div className="ad-signin-art" aria-hidden="true" />
        <section className="ad-signin-card">
          <div className="ad-signin-content">
            <img className="ad-signin-logo" src="/bhuvamart-logo.png" alt="BhuvaMart" width="150" height="50" />
            <div className="ad-signin-intro">
              <h1 id="admin-login-title">{title}</h1>
              <p>{description}</p>
            </div>
            {children}
            <a className="ad-signin-back" href="/"><ArrowLeft size={16} aria-hidden="true" /> View storefront</a>
          </div>
        </section>
      </div>
    </main>
  );
}
