import React from 'react';
import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';
import { useWishlist } from '../context/WishlistContext';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/useCategories';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import ProductCard from '../components/product/ProductCard';
import { EmptyState } from '../components/ui';
import { t } from '../i18n';

const Wishlist = () => {
  usePageTitle('Wishlist');
  const { wishlistItems = [] } = useWishlist();
  const { isAuthenticated } = useAuth();
  const items = wishlistItems.filter((p) => p && (p._id || p.id) && p.name);

  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: 'Wishlist' }]} />
      <header className="page-hero" style={{ paddingBottom: 'var(--space-6)' }}>
        <h1>{t("Your wishlist")}</h1>
        {!isAuthenticated && items.length > 0 && (
          <p>
            <Link to="/login" className="link">
              {t("Sign in")}
            </Link>{' '}
            {t("to keep your saved items on every device.")}
          </p>
        )}
      </header>
      {items.length === 0 ? (
        <EmptyState
          icon={Heart}
          title={t("Nothing saved yet")}
          message="Tap the heart on any product to save it for later."
          action={
            <Link to="/shop" className="btn btn-primary">
              {t("Browse gifts")}
            </Link>
          }
        />
      ) : (
        <div className="product-grid">
          {items.map((p) => (
            <ProductCard key={p._id || p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
};

export default Wishlist;
