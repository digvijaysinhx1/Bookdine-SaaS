import { Navigate, Outlet, useLocation } from "react-router-dom";
import { RESTAURANT_ROLES } from "../constants/roles.js";
import { ROUTES } from "../constants/routes.js";
import { useAuth } from "../hooks/useAuth.js";
import Loader from "../components/Loader.jsx";

const ProtectedRoute = ({ allowedRoles = RESTAURANT_ROLES }) => {
  const { isAuthenticated, isInitializing, user, authError, recoveryActive } = useAuth();
  const location = useLocation();

  if (isInitializing) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader label="Checking session..." />
      </div>
    );
  }

  if (recoveryActive) return <Navigate to={ROUTES.resetPassword} replace />;

  if (!isAuthenticated) {
    return <Navigate to={ROUTES.login} replace state={{ from: location, message: authError }} />;
  }

  if (allowedRoles.length && !allowedRoles.includes(user.role)) {
    return <Navigate to={ROUTES.dashboard} replace />;
  }

  return <Outlet />;
};

export default ProtectedRoute;
