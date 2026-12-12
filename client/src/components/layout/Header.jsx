import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Search, Heart, ClipboardList, User, Menu, X, Bell, LogOut, LayoutDashboard, ChevronDown, LogIn, UserPlus, Home, Store, Palette, MessagesSquare, Signpost } from 'lucide-react';
import { useT, LanguageToggle } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useWishlist } from '../../context/WishlistContext';
import { useCategories } from '../../hooks/useCategories';
import notificationService from '../../services/notificationService';
import { useQuickEnquiry } from '../enquiry/QuickEnquiry';
import { BRAND } from '../../config/brand';

const CountBadge = ({ count, label }) =>
  count > 0 ? (
    // Keyed by the count so the small "pop" replays whenever it changes.
    <span key={count} className="icon-badge" aria-label={`${count} ${label}`}>
      {count > 99 ? '99+' : count}
    </span>
  ) : null;

const SearchForm = ({ id, onDone }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useT();
  const [q, setQ] = useState('');

  useEffect(() => {
    if (location.pathname === '/search') setQ(new URLSearchParams(location.search).get('q') || '');
  }, [location]);

  const submit = (e) => {
    e.preventDefault();
    const term = q.trim();
    if (!term) return;
    navigate(`/search?q=${encodeURIComponent(term)}`);
    onDone?.();
  };

  return (
    <form role="search" className="header-search" onSubmit={submit}>
      <label htmlFor={id} className="sr-only">
        {t('Search gifts and prints')}
      </label>
      <Search size={18} aria-hidden="true" />
      <input id={id} type="search" className="input" placeholder={t('Search mugs, frames, boards…')} value={q} onChange={(e) => setQ(e.target.value)} enterKeyHint="search" />
    </form>
  );
};

const AccountMenu = ({ user, onLogout }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const location = useLocation();
  const { t } = useT();

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' && e.key !== 'Escape') return;
      if (e.type === 'mousedown' && ref.current?.contains(e.target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="account-menu" ref={ref}>
      <button type="button" className="header-icon account-trigger" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
        <span className="avatar" aria-hidden="true">
          {(user.firstName || user.name || '?').charAt(0).toUpperCase()}
        </span>
        <span className="desktop-only account-name">{user.firstName || t('Account')}</span>
        <ChevronDown size={14} className="desktop-only" aria-hidden="true" />
        <span className="sr-only">{t('Account menu')}</span>
      </button>
      {open && (
        <div className="account-dropdown" role="menu">
          <p className="account-dropdown-head">
            <strong>{user.name || `${user.firstName} ${user.lastName}`}</strong>
            <span className="muted text-xs truncate">{user.email}</span>
          </p>
          <Link role="menuitem" to="/profile">
            <User size={16} /> {t('My profile')}
          </Link>
          <Link role="menuitem" to="/enquiries">
            <MessagesSquare size={16} /> {t('My enquiries')}
          </Link>
          <Link role="menuitem" to="/notifications">
            <Bell size={16} /> {t('Notifications')}
          </Link>
          {(user.role === 'admin' || user.role === 'staff') && (
            <Link role="menuitem" to="/admin">
              <LayoutDashboard size={16} /> {t('Admin dashboard')}
            </Link>
          )}
          <button role="menuitem" type="button" onClick={onLogout} className="danger">
            <LogOut size={16} /> {t('Sign out')}
          </button>
        </div>
      )}
    </div>
  );
};

const MobileDrawer = ({ open, onClose, user, onLogout }) => {
  const { categories } = useCategories();
  const panelRef = useRef(null);
  const { t } = useT();

  useEffect(() => {
    if (!open) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    setTimeout(() => panelRef.current?.querySelector('a, button')?.focus(), 30);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;
  // Portal: the sticky header's backdrop-filter would otherwise clip this fixed overlay.
  return createPortal(
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <nav className="drawer" ref={panelRef} aria-label={t('Main menu')}>
        <div className="drawer-head">
          <img src="/logo.svg" alt="" width="40" height="40" />
          <span className="brand-name">{BRAND}</span>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label={t('Close menu')}>
            <X size={22} />
          </button>
        </div>
        <div className="drawer-body">
          <NavLink to="/" end onClick={onClose}>
            <Home size={18} /> {t('Home')}
          </NavLink>
          <NavLink to="/shop" onClick={onClose}>
            <Store size={18} /> {t('Shop all')}
          </NavLink>
          <NavLink to="/hoarding" onClick={onClose}>
            <Signpost size={18} /> {t('Hoarding & Signage')}
          </NavLink>
          <NavLink to="/enquiry" onClick={onClose}>
            <Palette size={18} /> {t('Request a custom order')}
          </NavLink>
          <NavLink to="/contact" onClick={onClose}>
            <MessagesSquare size={18} /> {t('Contact us')}
          </NavLink>
          {categories.length > 0 && (
            <>
              <p className="drawer-label">{t('Categories')}</p>
              {categories.map((c) => (
                <NavLink key={c._id} to={`/category/${c.slug}`} onClick={onClose} className="drawer-sub">
                  {t(c.name)}
                </NavLink>
              ))}
            </>
          )}
          <p className="drawer-label">{t('Account')}</p>
          <div style={{ padding: '4px 0 8px' }}>
            <LanguageToggle className="btn btn-sm" />
          </div>
          <NavLink to="/wishlist" onClick={onClose}>
            <Heart size={18} /> {t('Wishlist')}
          </NavLink>
          <NavLink to="/cart" onClick={onClose}>
            <ClipboardList size={18} /> {t('Quote list')}
          </NavLink>
          {user ? (
            <>
              <NavLink to="/enquiries" onClick={onClose}>
                <MessagesSquare size={18} /> {t('My enquiries')}
              </NavLink>
              <NavLink to="/profile" onClick={onClose}>
                <User size={18} /> {t('My profile')}
              </NavLink>
              <NavLink to="/notifications" onClick={onClose}>
                <Bell size={18} /> {t('Notifications')}
              </NavLink>
              {(user.role === 'admin' || user.role === 'staff') && (
                <NavLink to="/admin" onClick={onClose}>
                  <LayoutDashboard size={18} /> {t('Admin dashboard')}
                </NavLink>
              )}
              <button type="button" className="danger" onClick={onLogout}>
                <LogOut size={18} /> {t('Sign out')}
              </button>
            </>
          ) : (
            <div className="stack" style={{ marginTop: 'var(--space-4)' }}>
              <Link to="/login" className="btn btn-primary btn-block" onClick={onClose}>
                <LogIn size={18} /> {t('Sign in')}
              </Link>
              <Link to="/register" className="btn btn-block" onClick={onClose}>
                <UserPlus size={18} /> {t('Create account')}
              </Link>
            </div>
          )}
        </div>
      </nav>
    </div>,
    document.body
  );
};

const Header = () => {
  const { user, isAuthenticated, logout } = useAuth();
  const { cartItems } = useCart();
  const { wishlistCount } = useWishlist();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const quick = useQuickEnquiry();
  const { t } = useT();

  // Adds a soft shadow once the page scrolls, so the sticky header separates from content.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => setDrawerOpen(false), [location.pathname]);

  useEffect(() => {
    if (!isAuthenticated) {
      setUnread(0);
      return;
    }
    notificationService
      .getUnreadCount()
      .then((res) => setUnread(res.data?.unreadCount || 0))
      .catch(() => {});
  }, [isAuthenticated, location.pathname]);

  const handleLogout = async () => {
    setDrawerOpen(false);
    await logout();
    navigate('/');
  };

  return (
    <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="container header-row">
        <button type="button" className="header-icon mobile-only" onClick={() => setDrawerOpen(true)} aria-label={t('Open menu')} aria-expanded={drawerOpen}>
          <Menu size={22} />
        </button>

        <Link to="/" className="brand" aria-label={`${BRAND} home`}>
          <img src="/logo.svg" alt="" width="44" height="44" />
          <span className="brand-text">
            <span className="brand-name">{BRAND}</span>
            <span className="brand-tag desktop-only">{t('Prints, gifts & signage')}</span>
          </span>
        </Link>

        <nav className="header-nav desktop-only" aria-label="Main">
          <NavLink to="/" end>
            {t('Home')}
          </NavLink>
          <NavLink to="/shop">{t('Shop')}</NavLink>
          <NavLink to="/hoarding">{t('Hoarding')}</NavLink>
          <NavLink to="/enquiry">{t('Custom order')}</NavLink>
          <NavLink to="/contact">{t('Contact')}</NavLink>
        </nav>

        <div className="header-search-wrap desktop-only">
          <SearchForm id="header-search" />
        </div>

        <div className="header-actions">
          <button type="button" className="btn btn-sm btn-gold desktop-only header-quote" onClick={() => quick.open({})}>
            {t('Get a quote')}
          </button>
          <LanguageToggle className="header-icon header-lang" compact />
          {isAuthenticated && (
            <Link to="/notifications" className="header-icon desktop-only" aria-label={t('Notifications')}>
              <Bell size={21} />
              <CountBadge count={unread} label="unread" />
            </Link>
          )}
          <Link to="/wishlist" className="header-icon" aria-label={t('Wishlist')}>
            <Heart size={21} />
            <CountBadge count={wishlistCount} label="saved" />
          </Link>
          <Link to="/cart" className="header-icon" aria-label={t('Quote list')} title={t('Quote list')}>
            <ClipboardList size={21} />
            <CountBadge count={cartItems.length} label="products in quote list" />
          </Link>
          {isAuthenticated && user ? (
            <AccountMenu user={user} onLogout={handleLogout} />
          ) : (
            <>
              <Link to="/login" state={{ from: location }} className="btn btn-sm btn-primary desktop-only" style={{ marginLeft: 6 }}>
                {t('Sign in')}
              </Link>
              <Link to="/login" state={{ from: location }} className="header-icon mobile-only" aria-label={t('Sign in')}>
                <User size={21} />
              </Link>
            </>
          )}
        </div>
      </div>

      <div className="container mobile-only header-mobile-search">
        <SearchForm id="header-search-mobile" />
      </div>

      <MobileDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} user={isAuthenticated ? user : null} onLogout={handleLogout} />
    </header>
  );
};

export default Header;
