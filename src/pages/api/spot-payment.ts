export const config = { api: { bodyParser: { sizeLimit: "16kb" } } };
export { spotPaymentHandler as default } from "../../../server/spot-payment.js";
