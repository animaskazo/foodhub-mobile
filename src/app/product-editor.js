import React from 'react';
import AdminOnly from '../../components/AdminOnly';
import ProductEditorScreen from '../../screens/ProductEditorScreen';

export default function ProductEditorRoute(props) {
  return <AdminOnly><ProductEditorScreen {...props} /></AdminOnly>;
}
