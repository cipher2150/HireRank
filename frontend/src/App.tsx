import { Skeleton } from '@mui/material';
import { lazy, Suspense } from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router';
import { getToken } from './api/client';
import Layout from './components/Layout';
import Landing from './pages/Landing';

// Signed-in pages pull in the DataGrid; load them on demand so the landing page stays light.
const Candidates = lazy(() => import('./pages/Candidates'));
const JobForm = lazy(() => import('./pages/JobForm'));
const Jobs = lazy(() => import('./pages/Jobs'));
const RankingPage = lazy(() => import('./pages/Ranking'));

function RequireToken() {
  if (!getToken()) return <Navigate to="/" replace />;
  return (
    <Suspense fallback={<Skeleton variant="rounded" height={320} />}>
      <Outlet />
    </Suspense>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={getToken() ? <Navigate to="/jobs" replace /> : <Landing />} />
        <Route element={<RequireToken />}>
          <Route path="jobs" element={<Jobs />} />
          <Route path="jobs/new" element={<JobForm />} />
          <Route path="jobs/:id" element={<RankingPage />} />
          <Route path="jobs/:id/edit" element={<JobForm />} />
          <Route path="candidates" element={<Candidates />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
