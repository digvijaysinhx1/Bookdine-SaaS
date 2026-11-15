import { HttpError } from "../utils/httpError.js";
import { environment as runtimeEnvironment } from "../config/environment.js";

const resolveResendConfiguration = (environment) => ({
  provider: String(environment.EMAIL_PROVIDER || "").trim().toLowerCase(),
  apiKey: String(environment.RESEND_API_KEY || "").trim(),
  // EMAIL_FROM is supported for existing deployments and may use Resend's "Name <email>" format.
  fromAddress: extractAddress(environment.EMAIL_FROM_ADDRESS || environment.EMAIL_FROM || ""),
  fromName: String(environment.EMAIL_FROM_NAME || "Bookdine").replace(/[\r\n<>]/g, "").trim(),
});

const extractAddress = (value) => {
  const raw = String(value || "").trim();
  const bracketedAddress = raw.match(/<\s*([^<>]+?)\s*>/);
  return (bracketedAddress?.[1] || raw).trim();
};

export const getEmailProviderConfigurationStatus = (environment = runtimeEnvironment) => {
  const config = resolveResendConfiguration(environment);
  return {
    provider: config.provider === "resend" ? "resend" : config.provider ? "other" : "missing",
    resendApiKeyConfigured: Boolean(config.apiKey),
    fromAddressConfigured: Boolean(config.fromAddress),
  };
};

export const createResendProvider = ({
  environment = runtimeEnvironment,
  fetchImpl = fetch,
} = {}) => ({
  async send({ to, subject, html, text, idempotencyKey }) {
    const config = resolveResendConfiguration(environment);
    if (
      config.provider !== "resend" ||
      !config.apiKey ||
      !config.fromAddress
    ) {
      const error = new HttpError(
        503,
        "Transactional email is not configured",
        "EMAIL_PROVIDER_NOT_CONFIGURED",
      );
      error.retryable = false;
      throw error;
    }
    const fromName = config.fromName;
    const fromAddress = config.fromAddress.replace(/[\r\n<>]/g, "");
    const response = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        from: `${fromName} <${fromAddress}>`,
        to: [to],
        subject,
        html,
        text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      let providerError;
      try {
        providerError = await response.clone().json();
      } catch {
        /* Provider error bodies are optional. */
      }
      const error = new Error(
        `Email provider returned HTTP ${response.status}`,
      );
      const providerCode = providerError?.name;
      const providerMessage = String(providerError?.message || "");
      const senderVerificationFailure =
        /domain|sender|from address|from email/i.test(providerMessage) &&
        /verify|verified|unverified|not allowed|not authorized/i.test(providerMessage);
      error.code = senderVerificationFailure
        ? "EMAIL_SENDER_NOT_VERIFIED"
        : typeof providerCode === "string"
          ? providerCode
          : `HTTP_${response.status}`;
      error.retryable =
        response.status === 429 ||
        response.status >= 500 ||
        (response.status === 409 && providerCode === "concurrent_idempotent_requests");
      throw error;
    }
    return response.json();
  },
});

const provider = createResendProvider();
export const sendTransactionalEmail = provider.send;
