import StatusBadge from "./StatusBadge.jsx";

// Compatibility wrapper for existing reservation views.
const ReservationStatusBadge = ({ status, ...props }) => <StatusBadge status={status} {...props} />;
export default ReservationStatusBadge;
