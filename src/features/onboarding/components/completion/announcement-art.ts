// Draw the layered orbital sculpture in the partner's color at the PNG's native resolution.
export function drawAnnouncementArt(ctx: CanvasRenderingContext2D, accent: string) {
  const tint = (color: string, percent: number) => `color-mix(in srgb, ${accent} ${percent}%, ${color})`;
  const backdrop = ctx.createLinearGradient(0, 0, 1200, 630);
  backdrop.addColorStop(0, "#0b1022");
  backdrop.addColorStop(1, tint("#0c1225", 12));
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, 1200, 630);

  const glow = ctx.createRadialGradient(962, 280, 25, 962, 280, 455);
  glow.addColorStop(0, tint("#383e70", 33));
  glow.addColorStop(1, "transparent");
  ctx.fillStyle = glow;
  ctx.fillRect(490, 0, 710, 630);

  ctx.save();
  ctx.translate(939, 288);
  ctx.rotate(-0.43);
  // Build the far, lower rings first so each rim can occlude the one below it.
  for (let index = 0; index < 9; index++) {
    const latitude = (index - 4) / 4.6;
    const radius = 201 * Math.sqrt(1 - latitude ** 2);
    const height = radius * 0.39;
    const y = (4 - index) * 39;
    const face = ctx.createLinearGradient(-radius, -height, radius * 0.9, height);
    face.addColorStop(0, "#c0ebff");
    face.addColorStop(0.18, "#c2ecff");
    face.addColorStop(0.39, tint("#8aabf6", 26));
    face.addColorStop(0.7, tint("#eddbff", 12));
    face.addColorStop(1, tint("#7f7bef", 52));
    const edge = ctx.createLinearGradient(-radius, 0, radius, 6);
    edge.addColorStop(0, tint("#586abe", 36));
    edge.addColorStop(0.24, tint("#a3c3fa", 32));
    edge.addColorStop(0.57, tint("#544db3", 54));
    edge.addColorStop(1, tint("#15122d", 35));

    const ring = new Path2D();
    ring.ellipse(0, 0, radius, height, 0, 0, Math.PI * 2);
    ring.closePath();
    ring.moveTo(radius * 0.77, 0);
    ring.ellipse(0, 0, radius * 0.77, height * 0.77, 0, 0, Math.PI * 2);
    ring.closePath();
    ctx.save();
    ctx.translate(0, y + 9);
    ctx.fillStyle = edge;
    for (let depth = 9; depth > 0; depth--) {
      ctx.fill(ring, "evenodd");
      ctx.translate(0, -1);
    }
    ctx.fillStyle = face;
    ctx.fill(ring, "evenodd");
    ctx.strokeStyle = "rgba(225, 235, 255, 0.42)";
    ctx.lineWidth = 0.85;
    ctx.stroke(ring);
    ctx.restore();
  }
  ctx.restore();
}
