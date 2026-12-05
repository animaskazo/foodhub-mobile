import React from 'react';
import AdminOnly from '../../components/AdminOnly';
import ProductsScreen from '../../screens/ProductsScreen';

export default function ProductsRoute(props) {
  return <AdminOnly><ProductsScreen {...props} /></AdminOnly>;
}
