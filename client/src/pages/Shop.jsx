import React from 'react';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import CatalogView from '../components/product/CatalogView';
import { usePageTitle } from '../hooks/useCategories';

const Shop = () => {
  usePageTitle('Shop all gifts');
  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: 'Shop' }]} />
      <header className="page-hero">
        <span className="eyebrow">Made to order</span>
        <h1>Personalised prints &amp; gifts</h1>
        <p>Custom mugs, photo frames, t-shirts, cushions and more — printed with your photos, names and messages.</p>
      </header>
      <CatalogView />
    </div>
  );
};

export default Shop;
