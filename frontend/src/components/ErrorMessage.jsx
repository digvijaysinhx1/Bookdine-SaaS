import Alert from "./Alert.jsx";

const ErrorMessage = ({ title = "Something went wrong", message, className = "" }) => {
  if (!message) {
    return null;
  }

  return (
    <Alert variant="error" title={title} className={className}>{message}</Alert>
  );
};

export default ErrorMessage;
