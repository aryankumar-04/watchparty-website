import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { SettingsProvider } from './context/SettingsContext'
import { FriendsProvider } from './context/FriendsContext'
import ProtectedRoute from './components/common/ProtectedRoute'
import PublicRoute from './components/common/PublicRoute'
import LandingPage from './pages/LandingPage'
import Login from './pages/Login'
import SignupStep1 from './pages/SignupStep1'
import SignupStep2 from './pages/SignupStep2'
import RoomsDashboard from './pages/RoomsDashboard'
import RoomView from './pages/RoomView'
import FriendsView from './pages/FriendsView'
import SettingsView from './pages/SettingsView'

export default function App() {
  return (
    <AuthProvider>
      <SettingsProvider>
        <FriendsProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route
                path="/login"
                element={
                  <PublicRoute>
                    <Login />
                  </PublicRoute>
                }
              />
              <Route
                path="/signup"
                element={
                  <PublicRoute>
                    <SignupStep1 />
                  </PublicRoute>
                }
              />
              <Route
                path="/signup/step-2"
                element={
                  <PublicRoute>
                    <SignupStep2 />
                  </PublicRoute>
                }
              />

              {/* Protected Routes */}
              <Route
                path="/room"
                element={
                  <ProtectedRoute>
                    <RoomsDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/rooms"
                element={
                  <ProtectedRoute>
                    <RoomsDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/room/:id"
                element={
                  <ProtectedRoute>
                    <RoomView />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/friends"
                element={
                  <ProtectedRoute>
                    <FriendsView />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <SettingsView />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/settings/:tab"
                element={
                  <ProtectedRoute>
                    <SettingsView />
                  </ProtectedRoute>
                }
              />

              <Route path="/app/*" element={<Navigate to="/room" replace />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </FriendsProvider>
    </SettingsProvider>
  </AuthProvider>
  )
}
