import { FUNDING_AMOUNT } from "../../config/funding.js";
export const onboardingSteps = [
  {
    id: "welcome",
    name: "Welcome",
    title: "Welcome to dPERPS",
    intro: "Your community. Your trading experience.",
  },
  {
    id: "networks",
    name: "Networks",
    title: "Choose your network",
    intro:
      "Choose the network where your DEX will be deployed and where users will deposit funds.",
  },
  {
    id: "partner",
    name: "Reserved",
    title: "Reserved",
    intro: "",
  },
  {
    id: "websites",
    name: "Reserved",
    title: "Reserved",
    intro: "",
  },
  {
    id: "revenue",
    name: "Earnings",
    title: "Set your platform fee",
    intro: "Choose where to receive your revenue and set the platform fee charged on your users’ trades.",
  },
  {
    id: "terms",
    name: "Review setup",
    title: "Review your setup",
    intro: "",
  },
  {
    id: "funding",
    name: "Deposit",
    title: "Deposit to your trading account",
    intro: `Deposit ${FUNDING_AMOUNT} USDC into your Perps trading account, or continue with an eligible existing balance.`,
  },
  { id: "integration-choice", name: "Integration", title: "How would you like to launch Perps?", intro: "Choose a ready-made trading interface or connect directly through our API." },
  { id: "app-url", name: "DEX URL", title: "DEX URL", intro: "Add your DEX URL if it’s ready." },
  { id: "build-ui", name: "Build your DEX", title: "Build your DEX", intro: "" },
  { id: "dex-name", name: "DEX name", title: "Name your DEX", intro: "We’ll suggest an Affiliate ID from this name. You can edit it on Review." },
] as const;

export const WELCOME_STEP = 0;
export const NETWORKS_STEP = 1;
export const PARTNER_STEP = 2;
/** Reserved saved step ID; not a current setup navigation target. */
export const WEBSITES_STEP = 3;
export const REVENUE_STEP = 4;
export const TERMS_STEP = 5;
export const FUNDING_STEP = 6;
export const INTEGRATION_CHOICE_STEP = 7;
export const APP_URL_STEP = 8;
export const BUILD_UI_STEP = 9;
export const DEX_NAME_STEP = 10;
/** Navigation order is separate from the stable saved step IDs above. */
export const onboardingStepOrder: readonly number[] = [
  WELCOME_STEP, INTEGRATION_CHOICE_STEP, DEX_NAME_STEP, NETWORKS_STEP, REVENUE_STEP, APP_URL_STEP, FUNDING_STEP, TERMS_STEP,
];
export type OnboardingStepId = (typeof onboardingSteps)[number]["id"];

export interface StepProgress {
  target?: number;
  name: string;
  active: boolean;
  done: boolean;
  disabled: boolean;
}
