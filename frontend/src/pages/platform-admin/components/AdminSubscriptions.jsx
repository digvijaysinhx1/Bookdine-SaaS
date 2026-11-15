import { useParams } from "react-router-dom";
import AdminSubscriptionDetail from "./AdminSubscriptionDetail.jsx";
import AdminSubscriptionList from "./AdminSubscriptionList.jsx";

export default function AdminSubscriptions({ token }) {
  const { slug } = useParams();
  return slug ? <AdminSubscriptionDetail token={token} /> : <AdminSubscriptionList token={token} />;
}
