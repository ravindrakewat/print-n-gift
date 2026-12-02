import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Package, CreditCard, Truck, CheckCircle2, XCircle, Tag, Trash2, CheckCheck, MessagesSquare } from 'lucide-react';
import notificationService from '../services/notificationService';
import { usePageTitle } from '../hooks/useCategories';
import Breadcrumbs from '../components/layout/Breadcrumbs';
import { EmptyState, ErrorState, Pagination, Skeleton } from '../components/ui';
import { errorMessage, formatDateTime } from '../utils/format';
import { t } from '../i18n';

const ICONS = {
  PAYMENT_SUCCESS: [CreditCard, 'success'],
  PAYMENT_FAILED: [CreditCard, 'danger'],
  ORDER_PLACED: [Package, 'info'],
  ORDER_CONFIRMED: [Package, 'info'],
  ORDER_PROCESSING: [Package, 'info'],
  ORDER_PACKED: [Package, 'info'],
  ORDER_SHIPPED: [Truck, 'gold'],
  SHIPMENT_TRACKING: [Truck, 'gold'],
  ORDER_DELIVERED: [CheckCircle2, 'success'],
  ORDER_CANCELLED: [XCircle, 'danger'],
  COUPON: [Tag, 'gold'],
  PROMOTION: [Tag, 'gold'],
  ENQUIRY_UPDATE: [MessagesSquare, 'info'],
};

/** Enquiry notifications carry the enquiry number in referenceId ("enquiry:ENQ-…:n"). */
const enquiryNumberOf = (n) => (n.type === 'ENQUIRY_UPDATE' && /^enquiry:(ENQ-[\w-]+):/.exec(n.referenceId || '')?.[1]) || '';

const Notifications = () => {
  usePageTitle('Notifications');
  const [filter, setFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await notificationService.getNotifications(page, 15, filter === 'UNREAD' ? 'false' : undefined);
      // The API sends the list in `data`, with unreadCount and pagination beside it.
      const d = res || {};
      const items = Array.isArray(d.data) ? d.data : d.data?.notifications || [];
      const unread = d.unreadCount ?? d.data?.unreadCount ?? 0;
      const pages = (d.pagination || d.data?.pagination)?.pages || 1;
      setData({ items, unread, pages });
    } catch (err) {
      setError(errorMessage(err, 'We could not load your notifications.'));
    }
  }, [page, filter]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn) => {
    try {
      await fn();
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="container container-narrow page">
      <Breadcrumbs items={[{ label: 'Notifications' }]} />
      <header className="row-between page-hero" style={{ paddingBottom: 'var(--space-5)' }}>
        <h1>{t("Notifications")}</h1>
        {data?.unread > 0 && (
          <button type="button" className="btn btn-sm" onClick={() => act(() => notificationService.markAllAsRead())}>
            <CheckCheck size={15} /> {t("Mark all as read")}
          </button>
        )}
      </header>

      <div className="chip-row" role="group" aria-label={t("Filter")} style={{ marginBottom: 'var(--space-5)' }}>
        {[
          ['ALL', 'All'],
          ['UNREAD', `Unread${data?.unread ? ` (${data.unread})` : ''}`],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="chip"
            aria-pressed={filter === key}
            onClick={() => {
              setFilter(key);
              setPage(1);
            }}
          >
            {t(label)}
          </button>
        ))}
      </div>

      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : !data ? (
        <div className="stack">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} height={76} radius="var(--radius-md)" />
          ))}
        </div>
      ) : data.items.length === 0 ? (
        <EmptyState icon={Bell} title={filter === 'UNREAD' ? 'You’re all caught up' : 'No notifications yet'} message="Updates on your enquiries and orders will appear here." />
      ) : (
        <>
          <ul className="notif-list">
            {data.items.map((n) => {
              const [Icon, tone] = ICONS[n.type] || [Bell, 'info'];
              return (
                <li key={n._id} className={`notif ${n.isRead ? '' : 'is-unread'}`}>
                  <span className={`notif-icon badge-${tone}`} aria-hidden="true">
                    <Icon size={18} />
                  </span>
                  <div className="notif-body">
                    <p className="notif-title">
                      {!n.isRead && <span className="sr-only">{t("Unread:")} </span>}
                      {n.title}
                    </p>
                    <p className="text-sm muted">{n.message}</p>
                    <p className="text-xs muted">
                      {formatDateTime(n.createdAt)}
                      {enquiryNumberOf(n) && (
                        <>
                          {' · '}
                          <Link className="link" to={`/enquiries/${enquiryNumberOf(n)}`} onClick={() => !n.isRead && notificationService.markAsRead(n._id)}>
                            {t("View enquiry")}
                          </Link>
                        </>
                      )}
                      {n.orderNumber && (
                        <>
                          {' · '}
                          <Link className="link" to={`/orders/${n.orderNumber}`} onClick={() => !n.isRead && notificationService.markAsRead(n._id)}>
                            {t("View order")}
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="notif-actions">
                    {!n.isRead && (
                      <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => act(() => notificationService.markAsRead(n._id))} aria-label={t("Mark as read")}>
                        <CheckCheck size={16} />
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost btn-sm btn-icon" onClick={() => act(() => notificationService.deleteNotification(n._id))} aria-label={t("Delete notification")}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination page={page} pages={data.pages} onChange={setPage} />
        </>
      )}
    </div>
  );
};

export default Notifications;
