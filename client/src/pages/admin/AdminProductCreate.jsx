import React from 'react';
import { useNavigate } from 'react-router-dom';
import { productService } from '../../services/productService';
import { PageHeader } from '../../components/admin/AdminUI';
import ProductForm from '../../components/admin/ProductForm';
import { errorMessage } from '../../utils/format';
import { t } from '../../i18n';

const AdminProductCreate = () => {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader back={{ to: '/admin/products', label: 'Products' }} title={t("Add product")} />
      <ProductForm
        submitLabel="Create product"
        draftKey="new"
        onCancel={() => navigate('/admin/products')}
        onSubmit={async (payload) => {
          try {
            await productService.createProduct(payload);
            navigate('/admin/products', { replace: true });
          } catch (err) {
            throw new Error(errorMessage(err, 'Could not create the product.'));
          }
        }}
      />
    </>
  );
};

export default AdminProductCreate;
