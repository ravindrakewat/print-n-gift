import React, { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Package, Layers, Boxes, ShoppingBag, Truck, FileText, Users, Ticket, MessageSquare, Image,
  BarChart2, Settings, CreditCard, Receipt, BookUser, Wallet, Menu, X, PanelLeftClose, PanelLeftOpen, Store, LogOut, MessagesSquare, Hammer, ChevronDown,
  HardHat, CalendarCheck, IndianRupee, UserCircle, Lock,
} from 'lucide-react';
import { canOpen, can, isOwner, isStaff } from '../../utils/permissions';
import { useT, LanguageToggle } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { adminListEnquiries } from '../../services/enquiryService';
import { BRAND } from '../../config/brand';

// Day-to-day work first. Pages from the old online-checkout shop live under "More".
const NAV = [
  ['Overview', [['Dashboard', LayoutDashboard, '/admin/dashboard']]],
  ['Work', [['Enquiries', MessagesSquare, '/admin/enquiries'], ['Jobs', Hammer, '/admin/jobs'], ['Payments', CreditCard, '/admin/payments']]],
  ['Billing', [['Bills', Receipt, '/admin/bills'], ['Customer accounts', BookUser, '/admin/parties'], ['Payments received', Wallet, '/admin/receipts']]],
  ['Catalogue', [['Products', Package, '/admin/products'], ['Categories', Layers, '/admin/categories'], ['Banners', Image, '/admin/banners'], ['Reviews', MessageSquare, '/admin/reviews']]],
  ['Staff', [['Staff', HardHat, '/admin/staff'], ['Attendance', CalendarCheck, '/admin/attendance'], ['Salary', IndianRupee, '/admin/salary']]],
  ['Store', [['Customers', Users, '/admin/customers'], ['Settings', Settings, '/admin/settings']]],
];
const MORE = [
  ['Reports', BarChart2, '/admin/reports'],
  ['Orders', ShoppingBag, '/admin/orders'],
  ['Shipments', Truck, '/admin/shipments'],
  ['Invoices', FileText, '/admin/invoices'],
  ['Inventory', Boxes, '/admin/inventory'],
  ['Coupons', Ticket, '/admin/coupons'],
];

/** A short two-note chime for a new enquiry (Web Audio; silent if the browser blocks it). */
const chime = () => {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1320].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.connect(gain);
      gain.connect(ctx.destination);
      const at = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
      osc.start(at);
      osc.stop(at + 0.26);
    });
    setTimeout(() => ctx.close(), 800);
  } catch (_) {}
};

const readCollapsed = () => {
  try {
    return localStorage.getItem('admin_sidebar_collapsed') === '1';
  } catch (_) {
    return false;
  }
};

const AdminLayout = () => {
  const { user, logout } = useAuth();
  const { t } = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [newEnquiries, setNewEnquiries] = useState(0);
  const staffLogin = isStaff(user);
  // Staff see only the pages their permissions allow; the server refuses the rest anyway.
  const nav = NAV.map(([group, items]) => [group, items.filter(([, , to]) => canOpen(user, to))]).filter(([, items]) => items.length);
  if (staffLogin) nav.push(['Me', [['My page', UserCircle, '/admin/me']]]);
  const more = MORE.filter(([, , to]) => canOpen(user, to));
  const allowed = canOpen(user, location.pathname) || location.pathname === '/admin' || location.pathname === '/admin/';
  const watchEnquiries = can(user, 'enquiries');
  const onMorePage = MORE.some(([, , to]) => location.pathname.startsWith(to));
  const [moreOpen, setMoreOpen] = useState(onMorePage);
  useEffect(() => {
    if (onMorePage) setMoreOpen(true);
  }, [onMorePage]);

  // Badge with the number of enquiries nobody has responded to yet. Refreshed every minute
  // while the admin is open (leads from ads should be called back fast): a new one plays a
  // short chime and the count shows in the browser tab title.
  const lastCount = useRef(null);
  useEffect(() => {
    if (!watchEnquiries) return undefined;
    const check = () =>
      adminListEnquiries({ status: 'NEW', limit: 1 })
        .then((res) => {
          const n = res.pagination?.total || 0;
          if (lastCount.current !== null && n > lastCount.current) chime();
          lastCount.current = n;
          setNewEnquiries(n);
        })
        .catch(() => {});
    check();
    const timer = setInterval(check, 60000);
    return () => clearInterval(timer);
  }, [location.pathname, watchEnquiries]);
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\+?\)\s*/, '');
    document.title = newEnquiries ? `(${newEnquiries > 99 ? '99+' : newEnquiries}) ${base}` : base;
  }, [newEnquiries, location.pathname]);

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
        {t('Skip to content')}
      </a>
      {mobileOpen && <div className="admin-scrim" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

      <aside className={`admin-sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Admin navigation">
        <div className="admin-brand">
          <img src="/logo.svg" alt="" width="36" height="36" />
          <span className="admin-brand-text">
            <strong>{BRAND}</strong>
            <span>{isOwner(user) ? 'Admin' : t('Staff')}</span>
          </span>
          <button type="button" className="admin-icon-btn admin-close-mobile" onClick={() => setMobileOpen(false)} aria-label="Close menu">
            <X size={20} />
          </button>
        </div>
        <nav className="admin-nav">
          {nav.map(([group, items]) => (
            <div key={group} className="admin-nav-group">
              <p className="admin-nav-label">{t(group)}</p>
              {items.map(([label, Icon, to]) => (
                <NavLink key={to} to={to} className="admin-nav-link" title={collapsed ? t(label) : undefined}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{t(label)}</span>
                  {to === '/admin/enquiries' && newEnquiries > 0 && (
                    <span className="admin-nav-badge" aria-label={`${newEnquiries} new`}>
                      {newEnquiries > 99 ? '99+' : newEnquiries}
                    </span>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
          {more.length > 0 && (
          <div className="admin-nav-group">
            <button type="button" className="admin-nav-label admin-nav-more" aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}>
              {t('More')} <ChevronDown size={14} aria-hidden="true" style={{ transform: moreOpen ? 'rotate(180deg)' : 'none' }} />
            </button>
            {moreOpen &&
              more.map(([label, Icon, to]) => (
                <NavLink key={to} to={to} className="admin-nav-link" title={collapsed ? t(label) : undefined}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{t(label)}</span>
                </NavLink>
              ))}
          </div>
          )}
        </nav>
        <div className="admin-sidebar-foot">
          <button type="button" className="admin-nav-link admin-collapse" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            <span>{t('Collapse')}</span>
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <button type="button" className="admin-icon-btn admin-menu-btn" onClick={() => setMobileOpen(true)} aria-label="Open menu" aria-expanded={mobileOpen}>
            <Menu size={22} />
          </button>
          <div className="admin-topbar-spacer" />
          <LanguageToggle className="btn btn-sm btn-ghost" />
          <Link to="/" className="btn btn-sm btn-ghost" target="_blank" rel="noopener">
            <Store size={16} /> <span className="desktop-only">{t('View store')}</span>
          </Link>
          <div className="admin-user">
            <span className="avatar" aria-hidden="true">
              {(user?.firstName || 'A').charAt(0).toUpperCase()}
            </span>
            <span className="admin-user-name desktop-only">
              <strong>{user?.firstName} {user?.lastName}</strong>
              <span className="text-xs muted">{staffLogin ? user?.phone : user?.email}</span>
            </span>
          </div>
          <button type="button" className="admin-icon-btn" onClick={signOut} aria-label={t('Sign out')} title={t('Sign out')}>
            <LogOut size={18} />
          </button>
        </header>
        <main id="admin-main" className="admin-content" tabIndex={-1}>
          {allowed ? (
            <Outlet />
          ) : (
            <div className="admin-no-access">
              <Lock size={28} aria-hidden="true" />
              <h1 className="h3">{t('You do not have access to this page')}</h1>
              <p className="muted">{t('Ask the owner to give you access.')}</p>
              <Link to="/admin" className="btn btn-sm">
                {t('Go to my pages')}
              </Link>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
