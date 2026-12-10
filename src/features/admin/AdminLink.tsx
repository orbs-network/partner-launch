import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { navigateWithinApp } from "@/hooks/useSearchLocation";
import { useAdminLinkVisible } from "./admin-access";

export function AdminLink({ disabled }: { disabled: boolean }) {
  const visible = useAdminLinkVisible();
  if (!visible) return null;
  return <Button asChild variant="secondary" size="sm" className="min-h-11 rounded-full px-4 text-[13px] max-md:size-11 max-md:p-0">
    <a href="/admin" aria-label="Admin" title="Admin" aria-disabled={disabled || undefined}
      onClick={event => { if (disabled) event.preventDefault(); else navigateWithinApp(event); }}>
      <ShieldCheck size={16} aria-hidden="true" /><span className="max-md:sr-only">Admin</span>
    </a>
  </Button>;
}
