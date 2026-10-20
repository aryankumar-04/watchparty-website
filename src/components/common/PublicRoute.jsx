import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

export default function PublicRoute({ children }) {
  const { user, loading, isVerifyingAuth } = useAuth();

  if (loading) {
    return null;
  }

  // Treat as unauthenticated while verification is in progress (no premature redirect to /room)
  if (user && !isVerifyingAuth) {
    return <Navigate to="/room" replace />;
  }

  return children;
}
