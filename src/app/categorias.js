import React from 'react';
import AdminOnly from '../../components/AdminOnly';
import CategoriesScreen from '../../screens/CategoriesScreen';

export default function CategoriesRoute(props) {
  return <AdminOnly><CategoriesScreen {...props} /></AdminOnly>;
}
