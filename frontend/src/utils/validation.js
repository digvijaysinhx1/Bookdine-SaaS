export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD_LENGTH = 8;

export const validateEmail = (email) => {
  const value = email.trim();
  if (!value) return "Email is required.";
  return EMAIL_REGEX.test(value) ? "" : "Please enter a valid email address.";
};

export const validateNewPassword = (password) => {
  if (!password) return "Password is required.";
  if (password.length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  return "";
};

export const validateLoginForm = ({ email, password }) => {
  const errors = {};

  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;

  if (!password) {
    errors.password = "Password is required.";
  } else if (validateNewPassword(password)) errors.password = validateNewPassword(password);

  return errors;
};
