import { ADMIN_PROOF_TTL_MS, type AdminProof } from "./admin-proof";

const key = "partner-portal-admin-login";
let inMemory: AdminProof | undefined;

export function readAdminProof(address: string): AdminProof | undefined {
  let proof = inMemory;
  try { proof = JSON.parse(localStorage.getItem(key) ?? "null") ?? inMemory; } catch { /* Storage may be unavailable. */ }
  if (!proof || typeof proof.address !== "string" || proof.address.toLowerCase() !== address.toLowerCase() || proof.origin !== location.origin) return;
  const age = Date.now() - Date.parse(proof.issuedAt);
  return age >= -30_000 && age <= ADMIN_PROOF_TTL_MS ? proof : undefined;
}

export function saveAdminProof(proof: AdminProof) {
  try { localStorage.setItem(key, JSON.stringify(proof)); inMemory = undefined; } catch { inMemory = proof; }
}

export function clearAdminProof() {
  inMemory = undefined;
  try { localStorage.removeItem(key); } catch { /* Storage may be unavailable. */ }
}
