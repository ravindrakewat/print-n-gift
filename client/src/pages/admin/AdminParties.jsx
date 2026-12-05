import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus, Wallet, Users, PiggyBank } from 'lucide-react';
import { PageHeader, Toolbar, SearchBox, FilterSelect, DataTable, StatCard, useAdminList } from '../../components/admin/AdminUI';
import { WhatsAppIcon } from '../../components/common/WhatsAppButton';
import { PartyModal } from '../../components/billing/BillingModals';
import { listParties } from '../../services/billingService';
import { formatDate, formatINR } from '../../utils/format';
import { reminderWhatsapp } from '../../utils/billing';
import { useT } from '../../i18n';

/** Balance with colour: red = they owe us, green = advance with us. */
export const Balance = ({ value }) => {
  const { t } = useT();
  if (value > 0.5) return <strong className="text-danger">{formatINR(value)}</strong>;
  if (value < -0.5) return <span className="text-success">{t('{amount} advance', { amount: formatINR(-value) })}</span>;
  return <span className="muted">{t('Settled')}</span>;
};

const AdminParties = () => {
  const { t } = useT();
  const navigate = useNavigate();
  const list = useAdminList(listParties, { filterKeys: ['dues'] });
  const { query, set } = list;
  const [adding, setAdding] = useState(false);
  const s = list.summary;

  return (
    <>
      <PageHeader
        title="Customer accounts"
        description="Khata for every customer: bills, payments and balance. Regular customers can pay monthly or yearly."
        actions={
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
            <UserPlus size={16} /> {t('New customer')}
          </button>
        }
      />

      <div className="stat-grid">
        <StatCard label="To collect" value={formatINR(s?.receivable)} hint={s ? t('{count} customers with dues', { count: s.withDues }) : undefined} icon={Wallet} tone="danger" loading={!s} to="/admin/parties?dues=1" />
        <StatCard label="Advance with us" value={formatINR(s?.advance)} icon={PiggyBank} tone="gold" loading={!s} />
        <StatCard label="Customers" value={list.pagination?.total ?? '—'} icon={Users} loading={!s} />
      </div>

      <Toolbar>
        <SearchBox value={query.search} onChange={(v) => set({ search: v })} placeholder="Name, firm, mobile or GSTIN" label="Search customers" />
        <FilterSelect label={t('Show')} value={query.dues} onChange={(v) => set({ dues: v })} options={[['', 'All customers'], ['1', 'Only with dues (highest first)']]} />
      </Toolbar>

      <DataTable
        caption="Customer accounts"
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        rows={list.rows || []}
        pagination={list.pagination}
        onPageChange={(p) => set({ page: p })}
        empty={{ title: query.dues ? 'Nobody owes you anything' : 'No customers yet', message: query.dues ? undefined : 'Customers are added automatically when you make a bill, or add one here with their old balance.' }}
        columns={[
          {
            key: 'name',
            header: 'Customer',
            render: (p) => (
              <div>
                <Link to={`/admin/parties/${p._id}`} className="cell-title">
                  {p.firmName || p.name}
                </Link>
                <div className="text-xs muted">{[p.firmName && p.name, p.phone, p.gstin].filter(Boolean).join(' · ')}</div>
              </div>
            ),
          },
          { key: 'billCount', header: 'Bills', align: 'right', hideOnMobile: true, render: (p) => p.billCount || 0 },
          { key: 'lastBill', header: 'Last bill', hideOnMobile: true, render: (p) => (p.lastBill ? formatDate(p.lastBill) : '—') },
          { key: 'balance', header: 'Balance', align: 'right', render: (p) => <Balance value={p.balance} /> },
          {
            key: 'actions',
            header: '',
            align: 'right',
            render: (p) =>
              p.balance > 0.5 && p.phone ? (
                <a className="btn btn-sm btn-whatsapp" href={reminderWhatsapp(p)} target="_blank" rel="noopener noreferrer" title={t('Send a payment reminder')}>
                  <WhatsAppIcon size={15} /> {t('Remind')}
                </a>
              ) : null,
          },
        ]}
      />

      <PartyModal
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={(p) => {
          setAdding(false);
          navigate(`/admin/parties/${p._id}`);
        }}
      />
    </>
  );
};

export default AdminParties;
