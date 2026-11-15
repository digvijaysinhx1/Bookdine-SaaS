import app from "./app.js";
import { startReservationRealtime } from "./services/realtime.service.js";
import { startEmailDeliveryWorker } from "./services/emailDelivery.service.js";
import { getEmailProviderConfigurationStatus } from "./services/emailProvider.service.js";
import { razorpayConfigurationStatus } from "./services/payment/razorpayProvider.js";

const PORT = process.env.PORT || 3000;

startReservationRealtime();
startEmailDeliveryWorker();
console.info("Transactional email configuration", getEmailProviderConfigurationStatus());
console.info("Razorpay configuration", razorpayConfigurationStatus());

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
