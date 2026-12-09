import { ArrowUpRight, Download, ImageDown, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { DEFAULT_BRAND_COLOR, validateLogoDataUrl } from "../../dex-identity";
import { usePreviewCard } from "../../hooks/usePreviewCard";
import { createPreviewShareUrl, previewBrandColor, previewDisplayName, shareBrands, type ShareProduct } from "./preview-share";

export function CreatorLaunchCard({ displayName, partnerId, brandColor = DEFAULT_BRAND_COLOR, logoDataUrl, product = "perps", live = false }: {
  displayName: string;
  partnerId?: string;
  brandColor?: string;
  logoDataUrl?: string;
  product?: ShareProduct;
  live?: boolean;
}) {
  const name = previewDisplayName(displayName.trim() || partnerId || (product === "spot" ? "My Spot DEX" : "My DEX"));
  const color = previewBrandColor(brandColor);
  const logo = logoDataUrl && !validateLogoDataUrl(logoDataUrl) ? logoDataUrl : undefined;
  const { preview, retry } = usePreviewCard({ name, brandColor: color, logoDataUrl: logo, product, live });

  function downloadCard() {
    if (preview.status !== "ready") return;
    let objectUrl: string | undefined;
    try {
      objectUrl = URL.createObjectURL(preview.blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `${(partnerId || name).replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 80)}-announcement.png`;
      anchor.click();
      toast.success("Announcement image downloaded");
    } catch {
      toast.error("We couldn’t save your announcement image. Please try again.");
    } finally {
      if (objectUrl) {
        const url = objectUrl;
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    }
  }

  return (
    <section aria-label="DEX announcement">
      <div className={cn("relative aspect-[40/21] w-full overflow-hidden rounded-[14px] bg-(--surface) ring-1 ring-(--edge) md:rounded-[18px]", preview.status === "error" && "min-h-40")}>
        {preview.status === "ready" ? (
          <img src={preview.url} alt={`${name}${live ? ", now live" : ""}. ${shareBrands[product].credit}.`} width={1200} height={630} className="block size-full object-contain" />
        ) : preview.status === "error" ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center">
            <ImageDown size={24} className="text-(--icon-muted)" aria-hidden="true" />
            <p role="alert" className="max-w-full text-[13px] leading-relaxed text-(--muted)">We couldn’t prepare your announcement image.</p>
            <Button type="button" variant="secondary" className="min-h-11 px-3 py-2 text-[13px]" onClick={retry}><RotateCcw size={13} aria-hidden="true" /> Try again</Button>
          </div>
        ) : (
          <div className="absolute inset-0" role="status" aria-label="Preparing your announcement image" aria-busy="true">
            <Skeleton className="size-full rounded-none" />
          </div>
        )}
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2 max-[359px]:grid-cols-1">
        <Button asChild size="sm" className="h-11 rounded-xl text-[13px]">
          <a href={createPreviewShareUrl(name, product, live)} target="_blank" rel="noreferrer">Share to X <ArrowUpRight size={16} aria-hidden="true" /></a>
        </Button>
        <Button type="button" variant="secondary" size="sm" className="h-11 rounded-xl text-[13px]" disabled={preview.status !== "ready"} aria-busy={preview.status === "loading"} onClick={downloadCard}>
          <Download size={16} aria-hidden="true" /> Download image
        </Button>
      </div>
    </section>
  );
}
