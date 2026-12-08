import type { IncomingMessage, ServerResponse } from "node:http";
import { perpsDepositsHandler } from "../../../server/perps-deposits.js";

export default function depositHistory(request: IncomingMessage, response: ServerResponse) {
  if (request.method === "GET") return perpsDepositsHandler(request, response);
  response.setHeader("Allow", "GET");
  response.writeHead(405).end();
}
