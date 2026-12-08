import { createRazorpayWebhookService } from "../services/payment/razorpayWebhook.service.js";

const service = createRazorpayWebhookService();

export const receive = async (req, res) => {
  try {
    if (!Buffer.isBuffer(req.body)) return res.status(400).json({ success: false });
    const result = await service.process(req.body, req.get("x-razorpay-signature"), req.requestId);
    if (["invalid_signature", "invalid_payload"].includes(result.status)) return res.status(400).json({ success: false });
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("Razorpay webhook request failed", { request_id: req.requestId, code: error?.code || error?.name || "WEBHOOK_ERROR" });
    return res.status(500).json({ success: false });
  }
};
