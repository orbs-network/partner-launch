export function telegramText(value: string | number): string {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

export function telegramCode(value: string): string {
  return `<code>${telegramText(value)}</code>`;
}

export function telegramLink(url: string, label: string): string {
  return `<a href="${telegramText(url)}">${telegramText(label)}</a>`;
}
