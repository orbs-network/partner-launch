import { API_GUIDE_URL } from "@/config/links";
import { useIntegrationPrompt } from "../../hooks/useIntegrationPrompt";
import { InlinePromptCard } from "./InlinePromptCard";
import { PromptDocsLink } from "./PromptDocsLink";

export function InlineApiInstructions() {
  const { prompt, copyPrompt, summary } = useIntegrationPrompt(undefined, "api");
  return <InlinePromptCard integration summary={summary} prompt={prompt} onCopy={copyPrompt}>
    <PromptDocsLink href={API_GUIDE_URL}>API integration docs</PromptDocsLink>
  </InlinePromptCard>;
}
