import React from 'react';
import { Link } from 'react-router-dom';
import { Gift } from 'lucide-react';
import { EmptyState } from '../components/ui';
import { usePageTitle } from '../hooks/useCategories';

const NotFound = () => {
  usePageTitle('Page not found');
  return (
    <div className="container page">
      <EmptyState
        icon={Gift}
        title="We couldn’t find that page"
        message="The link may be broken, or the page may have moved."
        action={
          <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
            <Link to="/" className="btn btn-primary">
              Go to home
            </Link>
            <Link to="/shop" className="btn">
              Browse gifts
            </Link>
          </div>
        }
      />
    </div>
  );
};

export default NotFound;
