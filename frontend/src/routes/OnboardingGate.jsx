import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import Loader from "../components/Loader.jsx";
import { ROUTES } from "../constants/routes.js";
import { useAuth } from "../hooks/useAuth.js";
import { getOnboardingStatus } from "../services/onboardingService.js";

const OnboardingGate = ({ onboarding = false }) => {
  const { accessToken, user } = useAuth();
  const location = useLocation();
  const [state, setState] = useState({ loading: true, completed: false, next_step: null, subscription: null, error: "" });
  useEffect(() => {
    let alive = true;
    getOnboardingStatus(accessToken).then(({ data }) => { if (alive) setState({ loading: false, completed: Boolean(data.completed), next_step: data.next_step, subscription: data.subscription, error: "" }); })
      .catch((error) => { if (alive) setState({ loading: false, completed: false, subscription: null, error: error.message || "Unable to verify restaurant setup." }); });
    return () => { alive = false; };
  }, [accessToken]);
  if (state.loading) return <div className="flex min-h-screen items-center justify-center"><Loader label="Checking restaurant setup…" /></div>;
  if (state.error) return <div role="alert" className="mx-auto mt-12 max-w-lg rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">{state.error} Refresh the page to try again.</div>;
  if (onboarding && state.next_step === "dashboard") return <Navigate to={ROUTES.dashboard} replace />;
  if (state.next_step === "checkout" && user?.role === "RESTAURANT_ADMIN") return <Navigate to={`/checkout?plan=${state.subscription?.plan?.slug || "starter"}&billing=${state.subscription?.billing_interval || "monthly"}`} replace />;
  if (!onboarding && user?.role === "RESTAURANT_ADMIN" && state.next_step === "onboarding") return <Navigate to={ROUTES.onboarding} replace state={{ from: location }} />;
  return <Outlet />;
};

export default OnboardingGate;
