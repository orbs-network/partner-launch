import { FONT_FAMILY } from "../../../../config/typography";
import { DEFAULT_BRAND_COLOR, validateLogoDataUrl } from "../../dex-identity";
import { drawAnnouncementArt } from "./announcement-art";

export const DPERPS_PRODUCT_URL = "https://www.orbs.com/dperps/";
export type ShareProduct = "spot" | "perps";
export const shareBrands = {
  spot: { label: "Spot trading", credit: "Powered by Orbs", url: "https://swap.orbs.network/" },
  perps: { label: "Perpetuals", credit: "Built with dPERPS", url: DPERPS_PRODUCT_URL },
};

export function previewDisplayName(name: string): string {
  return Array.from(name.trim().replace(/\s+/gu, " ")).slice(0, 80).join("") || "my DEX";
}

/** Share only a public display name and the product page, never a setup payload. */
export function createPreviewShareUrl(name: string, product: ShareProduct = "perps", live = false): string {
  const brand = shareBrands[product];
  const url = new URL("https://x.com/intent/tweet");
  const displayName = previewDisplayName(name);
  url.searchParams.set("text", `${live ? `${displayName} is live` : `Introducing ${displayName}`}. ${brand.credit}.`);
  url.searchParams.set("url", brand.url);
  return url.href;
}

export function previewBrandColor(color: string): string {
  return /^#[a-fA-F0-9]{6}$/.test(color) ? color : DEFAULT_BRAND_COLOR;
}

function wrapText(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const character of Array.from(text)) {
    if (line && context.measureText(line + character).width > width) {
      const space = line.lastIndexOf(" ");
      lines.push(space > 0 ? line.slice(0, space) : line);
      line = space > 0 ? line.slice(space + 1) + character : character;
    } else line += character;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

async function loadLocalLogo(dataUrl: string): Promise<HTMLImageElement> {
  const invalid = validateLogoDataUrl(dataUrl);
  if (invalid) throw new Error(invalid);
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("We couldn’t read your logo. Try downloading again."));
    image.src = dataUrl;
  });
}

/** Render the public announcement locally, using only the name and branding. */
export async function createPreviewCardBlob({ name, brandColor, logoDataUrl, product = "perps", live = false }: {
  name: string;
  brandColor: string;
  logoDataUrl?: string;
  product?: ShareProduct;
  live?: boolean;
}): Promise<Blob> {
  const displayName = previewDisplayName(name);
  const mark = new Image();
  mark.src = product === "spot" ? "/orbs/orbs-mark.svg" : "/dperps-icon.svg";
  const [logo, productMark] = await Promise.all([
    logoDataUrl ? loadLocalLogo(logoDataUrl) : undefined,
    mark.decode().then(() => mark, () => undefined),
    document.fonts.load(`700 90px ${FONT_FAMILY}`, displayName),
    document.fonts.load(`500 26px ${FONT_FAMILY}`, displayName + shareBrands[product].credit),
  ]);
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 630;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image downloads aren’t available in this browser.");
  const color = previewBrandColor(brandColor);
  drawAnnouncementArt(context, color);
  const left = 66;
  context.textBaseline = "middle";
  context.beginPath();
  context.roundRect(left, 54, 52, 52, 15);
  context.fillStyle = logo ? "#f9faff" : "#232943";
  context.fill();
  if (logo) {
    const scale = Math.min(40 / logo.naturalWidth, 40 / logo.naturalHeight);
    const width = logo.naturalWidth * scale;
    const height = logo.naturalHeight * scale;
    context.drawImage(logo, left + 26 - width / 2, 80 - height / 2, width, height);
  } else {
    context.font = `700 29px ${FONT_FAMILY}`;
    context.fillStyle = "#e5e6ff";
    context.textAlign = "center";
    context.fillText(Array.from(displayName)[0].toUpperCase(), left + 26, 81);
  }
  context.textAlign = "left";
  context.font = `500 26px ${FONT_FAMILY}`;
  context.fillStyle = "#e1e6f6";
  context.fillText(shareBrands[product].label, left + 70, 81);

  // Fit the entire name in the left column, including an unbroken 80-character name.
  let size = 96;
  let lines: string[];
  do {
    context.font = `700 ${size}px ${FONT_FAMILY}`;
    lines = wrapText(context, displayName, 656);
    if (lines.length * size * 1.06 <= 231) break;
    size -= 2;
  } while (size >= 24);
  const lineHeight = size * 1.06;
  const nameTop = 316 - (lines.length * lineHeight) / 2;
  context.font = `500 27px ${FONT_FAMILY}`;
  context.fillStyle = live ? "#9af1d3" : "#b1bdf4";
  context.fillText(live ? "Now live" : "Introducing", left + 2, nameTop - 29);
  context.font = `700 ${size}px ${FONT_FAMILY}`;
  context.fillStyle = "#f7f8ff";
  lines.forEach((line, index) => context.fillText(line, left, nameTop + (index + 0.5) * lineHeight));

  context.fillStyle = "#353a54";
  context.fillRect(left, 522, 1068, 1);
  context.fillStyle = "#ced5ec";
  context.font = `500 24px ${FONT_FAMILY}`;
  if (productMark) context.drawImage(productMark, left, 548, 34, 34);
  context.fillText(shareBrands[product].credit, productMark ? left + 47 : left, 565);
  return new Promise((resolve, reject) => canvas.toBlob(
    (blob) => blob ? resolve(blob) : reject(new Error("We couldn’t create your image. Please try again.")),
    "image/png",
  ));
}
