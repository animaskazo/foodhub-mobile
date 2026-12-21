import React from 'react';
import AdminOnly from '../../components/AdminOnly';
import ExpenseEditorScreen from '../../screens/ExpenseEditorScreen';

export default function ExpenseEditorRoute(props) {
  return <AdminOnly><ExpenseEditorScreen {...props} /></AdminOnly>;
}
