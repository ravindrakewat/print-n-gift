import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import adminService from '../../services/adminService';
import { productService } from '../../services/productService';
import { PageHeader, useToast } from '../../components/admin/AdminUI';
import ProductForm from '../../components/admin/ProductForm';
import { ErrorState, Skeleton } from '../../components/ui';
import { errorMessage } from '../../utils/format';

const AdminProductEdit = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [toast, toastNode] = useToast();

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await adminService.getAdminProductDetail(id);
      setProduct(res.data);
      setVersion((v) => v + 1);
    } catch (err) {
      setError(errorMessage(err, 'Could not load this product.'));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!product) {
    return (
      <div className="stack">
        <Skeleton width={300} height={36} />
        <Skeleton height={420} radius="var(--radius-md)" />
      </div>
    );
  }

  return (
    <>
      <PageHeader back={{ to: '/admin/products', label: 'Products' }} title={product.name} description={`SKU ${product.sku}`} />
      <ProductForm
        key={version}
        initial={product}
        submitLabel="Save changes"
        draftKey={id}
        onCancel={() => navigate('/admin/products')}
        onSubmit={async (payload) => {
          try {
            await productService.updateProduct(id, payload);
            toast('Product saved');
            await load();
          } catch (err) {
            throw new Error(errorMessage(err, 'Could not save the product.'));
          }
        }}
      />
      {toastNode}
    </>
  );
};

export default AdminProductEdit;
