import type { NextApiRequest, NextApiResponse } from "next";

/** Payment tracking is handled by the external service once it is configured. */
export default function spotPaymentUnavailable(_request: NextApiRequest, response: NextApiResponse) {
  response.status(503).json({ error: "Deposit tracking is not connected yet." });
}
