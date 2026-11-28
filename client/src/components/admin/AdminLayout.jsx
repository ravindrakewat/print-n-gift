import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Package, Layers, Boxes, ShoppingBag, Truck, FileText, Users, Ticket, MessageSquare, Image,
  BarChart2, Settings, CreditCard, Menu, X, PanelLeftClose, PanelLeftOpen, Store, LogOut,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const NAV = [
  ['Overview', [['Dashboard', LayoutDashboard, '/admin/dashboard'], ['Reports', BarChart2, '/admin/reports']]],
  ['Sales', [['Orders', ShoppingBag, '/admin/orders'], ['Payments', CreditCard, '/admin/payments'], ['Shipments', Truck, '/admin/shipments'], ['Invoices', FileText, '/admin/invoices']]],
  ['Catalogue', [['Products', Package, '/admin/products'], ['Categories', Layers, '/admin/categories'], ['Inventory', Boxes, '/admin/inventory']]],
  ['Customers', [['Customers', Users, '/admin/customers'], ['Reviews', MessageSquare, '/admin/reviews']]],
  ['Marketing', [['Coupons', Ticket, '/admin/coupons'], ['Banners', Image, '/admin/banners']]],
  ['Store', [['Settings', Settings, '/admin/settings']]],
];

const readCollapsed = () => {
  try {
    return localStorage.getItem('admin_sidebar_collapsed') === '1';
  } catch (_) {
    return false;
  }
};

const AdminLayout = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => setMobileOpen(false), [location.pathname]);
  useEffect(() => {
    try {
      localStorage.setItem('admin_sidebar_collapsed', collapsed ? '1' : '0');
    } catch (_) {}
  }, [collapsed]);
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && setMobileOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  const signOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className={`admin ${collapsed ? 'is-collapsed' : ''}`}>
      <a href="#admin-main" className="skip-link">
        Skip to content
      </a>
      {mobileOpen && <div className="admin-scrim" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

      <aside className={`admin-sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Admin navigation">
        <div className="admin-brand">
          <img src="/logo.svg" alt="" width="36" height="36" />
          <span className="admin-brand-text">
            <strong>Print-N-Gift</strong>
            <span>Admin</span>
          </span>
          <button type="button" className="admin-icon-btn admin-close-mobile" onClick={() => setMobileOpen(false)} aria-label="Close menu">
            <X size={20} />
          </button>
        </div>
        <nav className="admin-nav">
          {NAV.map(([group, items]) => (
            <div key={group} className="admin-nav-group">
              <p className="admin-nav-label">{group}</p>
              {items.map(([label, Icon, to]) => (
                <NavLink key={to} to={to} className="admin-nav-link" title={collapsed ? label : undefined}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="admin-sidebar-foot">
          <button type="button" className="admin-nav-link admin-collapse" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            <span>Collapse</span>
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <button type="button" className="admin-icon-btn admin-menu-btn" onClick={() => setMobileOpen(true)} aria-label="Open menu" aria-expanded={mobileOpen}>
            <Menu size={22} />
          </button>
          <div className="admin-topbar-spacer" />
          <Link to="/" className="btn btn-sm btn-ghost" target="_blank" rel="noopener">
            <Store size={16} /> <span className="desktop-only">View store</span>
          </Link>
          <div className="admin-user">
            <span className="avatar" aria-hidden="true">
              {(user?.firstName || 'A').charAt(0).toUpperCase()}
            </span>
            <span className="admin-user-name desktop-only">
              <strong>{user?.firstName} {user?.lastName}</strong>
              <span className="text-xs muted">{user?.email}</span>
            </span>
          </div>
          <button type="button" className="admin-icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out">
            <LogOut size={18} />
          </button>
        </header>
        <main id="admin-main" className="admin-content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
