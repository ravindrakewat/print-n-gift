import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { categoryService } from '../services/categoryService';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import CatalogView from '../components/product/CatalogView';
import { EmptyState, Skeleton } from '../components/ui';
import { usePageTitle } from '../hooks/useCategories';
import { Gift } from 'lucide-react';
import { t } from '../i18n';

const Category = () => {
  const { slug } = useParams();
  const [category, setCategory] = useState(null);
  const [status, setStatus] = useState('loading');
  usePageTitle(category?.name);

  useEffect(() => {
    let active = true;
    setStatus('loading');
    categoryService
      .getPublicCategoryBySlug(slug)
      .then((res) => {
        if (!active) return;
        setCategory(res.data);
        setStatus(res.data ? 'ready' : 'missing');
      })
      .catch((err) => active && setStatus(err.response?.status === 404 ? 'missing' : 'ready'));
    return () => {
      active = false;
    };
  }, [slug]);

  if (status === 'missing') {
    return (
      <div className="container page">
        <EmptyState
          icon={Gift}
          title={t("Category not found")}
          message="This category may have moved. Browse all our personalised gifts instead."
          action={<Link to="/shop" className="btn btn-primary">{t("Browse all products")}</Link>}
        />
      </div>
    );
  }

  return (
    <div className="container page">
      <Breadcrumbs items={[{ label: 'Shop', link: '/shop' }, { label: category?.name || '…' }]} />
      <header className="page-hero">
        <span className="eyebrow">{t("Category")}</span>
        {status === 'loading' ? <Skeleton width="40%" height={40} /> : <h1>{t(category?.name)}</h1>}
        {category?.description && <p>{category.description}</p>}
      </header>
      <CatalogView fixedCategory={slug} />
    </div>
  );
};

export default Category;
