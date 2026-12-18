import React, { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import CatalogView from '../components/product/CatalogView';
import { usePageTitle } from '../hooks/useCategories';
import { t } from '../i18n';
import { trackSearch } from '../utils/tracking';

const SearchResults = () => {
  const [params] = useSearchParams();
  const query = (params.get('q') || '').trim();
  usePageTitle(query ? `Search: ${query}` : 'Search');
  // One Search event per new search term (header search, shop search box or a shared link).
  useEffect(() => {
    trackSearch(query);
  }, [query]);
  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: 'Search' }]} />
      <header className="page-hero">
        <span className="eyebrow">{t("Search results")}</span>
        <h1>{query ? <>Results for “{query}”</> : 'Search our store'}</h1>
      </header>
      <CatalogView search={query} />
    </div>
  );
};

export default SearchResults;
