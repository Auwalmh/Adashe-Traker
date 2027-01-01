import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import Login from './pages/Login'
import Home from './pages/Home'
import CreateGroup from './pages/CreateGroup'
import JoinGroup from './pages/JoinGroup'
import GroupDashboard from './pages/GroupDashboard'
import GroupMembers from './pages/GroupMembers'
import GroupHistory from './pages/GroupHistory'
import GroupInfo from './pages/GroupInfo'
import GroupCycle from './pages/GroupCycle'
import GroupWhereToPay from './pages/GroupWhereToPay'
import GroupAnnouncements from './pages/GroupAnnouncements'
import GroupFeedback from './pages/GroupFeedback'
import Profile from './pages/Profile'

function RequireAuth({ children }) {
  const { user, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <div className="p-6 text-sm text-stone-400">Loading…</div>
  if (!user) return <Navigate to="/login" state={{ from: location }} replace />
  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <RequireAuth>
            <Home />
          </RequireAuth>
        }
      />
      <Route
        path="/groups/new"
        element={
          <RequireAuth>
            <CreateGroup />
          </RequireAuth>
        }
      />
      <Route
        path="/groups/join"
        element={
          <RequireAuth>
            <JoinGroup />
          </RequireAuth>
        }
      />
      <Route
        path="/join/:code"
        element={
          <RequireAuth>
            <JoinGroup />
          </RequireAuth>
        }
      />
      <Route
        path="/groups/:groupId"
        element={
          <RequireAuth>
            <GroupDashboard />
          </RequireAuth>
        }
      />
      <Route
        path="/groups/:groupId/members"
        element={
          <RequireAuth>
            <GroupMembers />
          </RequireAuth>
        }
      />
      <Route
        path="/groups/:groupId/history"
        element={
          <RequireAuth>
            <GroupHistory />
          </RequireAuth>
        }
      />
      <Route
        path="/groups/:groupId/info"
        element={
          <RequireAuth>
            <GroupInfo />
          </RequireAuth>
        }
      />
      <Route
        path="/groups/:groupId/cycle"
        element={
          <RequireAuth>
            <GroupCycle />
          </RequireAuth>
        }
      />
      <Route
        path="/groups/:groupId/pay"
        element={
          <RequireAuth>
            <GroupWhereToPay />
          </RequireAuth>
        }
      />
      <Route
        path="/groups/:groupId/announcements"
        element={
          <RequireAuth>
            <GroupAnnouncements />
          </RequireAuth>
        }
      />
      <Route
        path="/groups/:groupId/feedback"
        element={
          <RequireAuth>
            <GroupFeedback />
          </RequireAuth>
        }
      />
      <Route
        path="/profile"
        element={
          <RequireAuth>
            <Profile />
          </RequireAuth>
        }
      />
    </Routes>
  )
}
