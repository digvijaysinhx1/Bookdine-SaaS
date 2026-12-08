import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { ROUTES } from "./constants/routes.js";
import { AuthProvider } from "./contexts/AuthContext.jsx";
import { useAuth } from "./hooks/useAuth.js";
import AuthLayout from "./layouts/AuthLayout.jsx";
import DashboardLayout from "./layouts/DashboardLayout.jsx";
import Login from "./pages/auth/Login.jsx";
import Dashboard from "./pages/dashboard/Dashboard.jsx";
import Settings from "./pages/dashboard/Settings.jsx";
import Tables from "./pages/dashboard/Tables.jsx";
import Reservations from "./pages/dashboard/Reservations.jsx";
import Loader from "./components/Loader.jsx";
import ProtectedRoute from "./routes/ProtectedRoute.jsx";
import PublicRoute from "./routes/PublicRoute.jsx";
import BookingWidget from "./pages/public/BookingWidget.jsx";
import Staff from "./pages/dashboard/Staff.jsx";
import PlatformAdmin from "./pages/platform-admin/PlatformAdmin.jsx";
import ReservationManagement from "./pages/public/ReservationManagement.jsx";
import AuditLogs from "./pages/dashboard/AuditLogs.jsx";
import Subscription from "./pages/dashboard/Subscription.jsx";
import Pricing from "./pages/public/Pricing.jsx";
import Onboarding from "./pages/auth/Onboarding.jsx";
import OnboardingGate from "./routes/OnboardingGate.jsx";
import Register from "./pages/auth/Register.jsx";
import PlanCheckout from "./pages/auth/PlanCheckout.jsx";
import Landing from "./pages/public/Landing.jsx";
import ForgotPassword from "./pages/auth/ForgotPassword.jsx";
import ResetPassword from "./pages/auth/ResetPassword.jsx";

const Analytics = lazy(() => import("./pages/dashboard/Analytics.jsx"));

const App = () => {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
};

const AppRoutes = () => {
  const { isAuthenticated, isInitializing } = useAuth();

  if (isInitializing) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader label="Loading application..." />
      </div>
    );
  }

  const defaultRoute = isAuthenticated ? ROUTES.dashboard : ROUTES.root;

  return (
    <Routes>
      <Route path="/book/:slug" element={<BookingWidget />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/manage/:slug" element={<ReservationManagement />} />
      <Route path="/platform-admin/*" element={<PlatformAdmin />} />
      <Route element={<AuthLayout />}>
        <Route path={ROUTES.forgotPassword} element={<ForgotPassword />} />
        <Route path={ROUTES.resetPassword} element={<ResetPassword />} />
      </Route>
      <Route path={ROUTES.root} element={isAuthenticated ? <Navigate to={defaultRoute} replace /> : <Landing />} />

      <Route element={<PublicRoute />}>
        <Route element={<AuthLayout />}>
          <Route path={ROUTES.login} element={<Login />} />
          <Route path={ROUTES.signup} element={<Register />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute allowedRoles={["RESTAURANT_ADMIN"]} />}>
        <Route path="/checkout" element={<PlanCheckout />} />
        <Route element={<OnboardingGate onboarding />}>
          <Route path={ROUTES.onboarding} element={<Onboarding />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<OnboardingGate />}>
        <Route element={<DashboardLayout />}>
          <Route path={ROUTES.dashboard} element={<Dashboard />} />
          <Route path={ROUTES.tables} element={<Tables />} />
          <Route path={ROUTES.reservations} element={<Reservations />} />
          <Route path={ROUTES.analytics} element={<Suspense fallback={<Loader label="Loading analytics…" />}><Analytics /></Suspense>} />
          <Route path={ROUTES.subscription} element={<Subscription />} />
          <Route element={<ProtectedRoute allowedRoles={["RESTAURANT_ADMIN"]} />}>
            <Route path={ROUTES.settings} element={<Settings />} />
            <Route path={ROUTES.staff} element={<Staff />} />
            <Route path={ROUTES.auditLogs} element={<AuditLogs />} />
          </Route>
        </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to={defaultRoute} replace />} />
    </Routes>
  );
};

export default App;
