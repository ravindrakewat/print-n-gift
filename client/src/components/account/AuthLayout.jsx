import React from 'react';

/** Two-column auth layout: brand image on wide screens, form card everywhere. */
const AuthLayout = ({ title, subtitle, children, footer }) => (
  <div className="auth-page">
    <div className="auth-visual" aria-hidden="true">
      <div className="auth-visual-text">
        <img src="/logo.svg" alt="" width="72" height="72" />
        <p>Personalised prints and gifts, made for your moments.</p>
      </div>
    </div>
    <div className="auth-panel">
      <div className="auth-card">
        <h1 className="h1">{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
        {children}
        {footer && <div className="auth-footer">{footer}</div>}
      </div>
    </div>
  </div>
);

export default AuthLayout;
