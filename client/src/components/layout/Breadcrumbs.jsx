import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { t } from '../../i18n';

/** items: [{ label, link? }]. The last item is the current page. Render inside a container. */
const Breadcrumbs = ({ items = [] }) => {
  if (!items.length) return null;
  return (
    <nav aria-label={t("Breadcrumb")}>
      <ol className="breadcrumbs" style={{ listStyle: 'none', margin: 0 }}>
        <li>
          <Link to="/">{t("Home")}</Link>
        </li>
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${item.label}-${i}`} className="row" style={{ gap: 6 }}>
              <ChevronRight size={14} aria-hidden="true" />
              {item.link && !last ? (
                <Link to={item.link}>{item.label}</Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className="truncate" style={{ maxWidth: '60vw' }}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default Breadcrumbs;
