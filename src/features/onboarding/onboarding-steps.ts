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
    name: "Affiliate ID",
    title: "Create your affiliate ID",
    intro: "Choose a unique affiliate ID. We’ll check its availability and submit your setup.",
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
    intro: "Check your details and accept the terms. You’ll choose your affiliate ID after the deposit step.",
  },
  {
    id: "funding",
    name: "Deposit",
    title: "Deposit to your trading account",
    intro: "Deposit 100 USDC into your Perps trading account, or continue with an eligible existing balance.",
  },
  { id: "integration-choice", name: "Integration", title: "How would you like to launch Perps?", intro: "Choose a ready-made trading interface or connect directly through our API." },
  { id: "app-url", name: "Contact and URL", title: "Contact and DEX URL", intro: "Tell us how to reach you and add your DEX URL if it is ready." },
  { id: "build-ui", name: "Build your DEX", title: "Build your DEX", intro: "" },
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
/** Navigation order is separate from the stable saved step IDs above. */
export const onboardingStepOrder: readonly number[] = [
  WELCOME_STEP, INTEGRATION_CHOICE_STEP, NETWORKS_STEP, REVENUE_STEP, APP_URL_STEP, TERMS_STEP, FUNDING_STEP, PARTNER_STEP,
];
export type OnboardingStepId = (typeof onboardingSteps)[number]["id"];

export interface StepProgress {
  target?: number;
  name: string;
  active: boolean;
  done: boolean;
  disabled: boolean;
}
