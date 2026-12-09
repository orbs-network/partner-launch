export const ADMIN_PAGE_SIZE = 12;

export interface AdminWorkspace {
  id: string;
  name: string;
  product: "spot" | "perps";
  status: "created" | "pending" | "approved" | "cancelled";
  createdAt: string;
  owner: string | null;
  reviewOnly?: boolean;
  claimedWallet?: string | null;
  requestedPartnerId?: string | null;
  partnerId: string | null;
  affiliateId: string | null;
  website: string | null;
  integration: "ui" | "api" | "existing" | null;
  chainIds: number[];
}

export interface AdminWorkspacePage {
  workspaces: AdminWorkspace[];
  hasMore: boolean;
}

export function adminWorkspacePath(id: string) {
  return `/admin/workspaces/${encodeURIComponent(id)}`;
}

export interface AdminWorkspaceDetail extends AdminWorkspace {
  registration: { user: string; partnerId: string; code: string; feeTenthsBps: number; timestamp: number; signature: string } | null;
  revenueWallet: string | null;
  owners: string[];
  fee: number | null;
  spotNetworks: { id: number; name: string }[] | null;
  deliveredAt: string | null;
  version: number;
  changeId: string | null;
  changeKind: "cancel" | "edit" | null;
  canResolveChange: boolean;
  notificationState: "queued" | "sending" | "delivered" | null;
  canReconcile: boolean;
  notificationAttempt: number | null;
  approvedAt: string | null;
  approvedBy: string | null;
  depositHash: string | null;
  depositChain: number | null;
  depositAmountUsdc: string | null;
  policyVersion: string | null;
}
