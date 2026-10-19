import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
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
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<SignupStep1 />} />
        <Route path="/signup/step-2" element={<SignupStep2 />} />
        <Route path="/rooms" element={<RoomsDashboard />} />
        <Route path="/room/:id" element={<RoomView />} />
        <Route path="/friends" element={<FriendsView />} />
        <Route path="/settings" element={<SettingsView />} />
        <Route path="/settings/:tab" element={<SettingsView />} />
        <Route path="/app/*" element={<Navigate to="/rooms" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
