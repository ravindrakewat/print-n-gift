import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { homePath } from '../../utils/permissions';

/** /admin → the first page this login may use (dashboard for the owner). */
const AdminHome = () => {
  const { user } = useAuth();
  return <Navigate to={homePath(user)} replace />;
};

export default AdminHome;
