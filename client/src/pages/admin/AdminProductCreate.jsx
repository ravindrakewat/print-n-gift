import React from 'react';
import { useNavigate } from 'react-router-dom';
import { productService } from '../../services/productService';
import { PageHeader } from '../../components/admin/AdminUI';
import ProductForm from '../../components/admin/ProductForm';
import { errorMessage } from '../../utils/format';

const AdminProductCreate = () => {
  const navigate = useNavigate();
  return (
    <>
      <PageHeader back={{ to: '/admin/products', label: 'Products' }} title="Add product" />
      <ProductForm
        submitLabel="Create product"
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
