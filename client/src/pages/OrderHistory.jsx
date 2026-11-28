import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Package, ChevronRight } from 'lucide-react';
import orderService from '../services/orderService';
import { usePageTitle } from '../hooks/useCategories';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import { EmptyState, ErrorState, Pagination, Skeleton, StatusBadge } from '../components/ui';
import { errorMessage, formatDate, formatINR } from '../utils/format';

const OrderHistory = () => {
  usePageTitle('My orders');
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    setData(null);
    try {
      const res = await orderService.getUserOrders(page, 10);
      setData({ orders: res.data || [], pages: res.pagination?.pages || 1 });
    } catch (err) {
      setError(errorMessage(err, 'We could not load your orders.'));
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="container container-narrow page">
      <Breadcrumbs items={[{ label: 'My orders' }]} />
      <header className="page-hero" style={{ paddingBottom: 'var(--space-6)' }}>
        <h1>My orders</h1>
      </header>

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? (
        <div className="stack">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} height={128} radius="var(--radius-lg)" />
          ))}
        </div>
      ) : data.orders.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No orders yet"
          message="When you place an order, you’ll be able to track it here."
          action={
            <Link to="/shop" className="btn btn-primary">
              Start shopping
            </Link>
          }
        />
      ) : (
        <>
          <ul className="order-list">
            {data.orders.map((o) => (
              <li key={o._id}>
                <Link to={`/orders/${o.orderNumber}`} className="order-card">
                  <div className="order-card-head">
                    <div>
                      <p className="order-card-number">#{o.orderNumber}</p>
                      <p className="text-xs muted">Placed {formatDate(o.createdAt)}</p>
                    </div>
                    <StatusBadge status={o.orderStatus} />
                  </div>
                  <div className="order-card-body">
                    <div className="order-thumbs" aria-hidden="true">
                      {o.items.slice(0, 3).map((i) => (
                        <img key={i.product} src={i.thumbnail || '/images/placeholder.svg'} alt="" width="52" height="52" loading="lazy" />
                      ))}
                      {o.items.length > 3 && <span>+{o.items.length - 3}</span>}
                    </div>
                    <p className="text-sm truncate" style={{ flex: 1, minWidth: 0 }}>
                      {o.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}
                    </p>
                    <div className="order-card-total">
                      <strong>{formatINR(o.grandTotal)}</strong>
                      <StatusBadge status={o.paymentStatus} kind="payment" />
                    </div>
                    <ChevronRight size={18} aria-hidden="true" className="muted" />
                  </div>
                  {o.orderStatus === 'PAYMENT_PENDING' && o.paymentMethod === 'ONLINE' && (
                    <p className="order-card-note">Payment not completed — open the order to pay or cancel.</p>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={page} pages={data.pages} onChange={(p) => setParams(p > 1 ? { page: String(p) } : {})} />
        </>
      )}
    </div>
  );
};

export default OrderHistory;
