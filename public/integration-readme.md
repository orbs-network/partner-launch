# Your dPERPS launch resources

- **Build my preview:** the portal prompt guides your assistant through customizing the [existing official app](https://github.com/orbs-network/perpetual-hub-frontend) and publishing your branded website. No GitHub account, fork, setup JSON or skill attachment is required. Allow roughly 30–60 minutes, plus first-time installs/team approval. Provide any missing branding preferences together, including a logo or text-only branding, dark/light appearance and primary color. Review the actual branded preview before the assistant selects an available address and you sign in to your hosting account. The permanent folder is supplied by your setup; updates reuse it and the same site.
- **Use the API:** follow [API getting started](https://docs.orbs.com/perps/api) for your existing app or service. Frontend hosting is not required.

The assistant saves your app in `~/Documents/dPERPS/<project-id>`, a private source backup in the parent `backups/` folder, and `DEPLOYMENT.md` inside the project. It reuses that exact folder/site for updates without scanning your disk. Fresh Mac tool installation stays in your home directory without sudo, Homebrew or Apple developer tools.

Use a compatible free hosting plan after checking your account and its terms. You create accounts, choose passwords and complete sign-in/MFA yourself. After design acceptance, the assistant completes publication without another deployment question, verifies the stable URL and reuses that site on updates. Costs, upgrades, automatic recharge and DNS changes require approval; custom domains are outside this launch. A missing WalletConnect project ID must not block launch or trigger Reown signup; an existing partner-owned ID is preserved.

For a new setup, set the assigned DEX ID as `VITE_DEX_ID` in local, preview and production builds. Verify the selected network on the fixed `global` lane and access from the deployed website. You can customize and publish your branded app while activation is pending. The app checks DEX ID registration and requires a matching wallet link for opening orders. Website publication does not confirm trading activation or network support. Do not reuse another partner’s contracts or configuration.

Wallet connection checks use an empty wallet or are skipped. No trading, signing, token approval, deposit or withdrawal is part of the launch check. The trading API requires its own wallet login and session signatures.

Wallet addresses, signatures and embedded logo data stay out of assistant launch URLs. Keep complete setup exports private for the team; do not put credentials, real environment files or proofs in source backups/notes.

The assistant’s final report gives your link, file/backup locations and remaining team work. It saves a ready-to-paste future-update prompt in `DEPLOYMENT.md` and redeploys to the same site and stable URL.

The [launch guide](./launch-guide.md) explains the handoff. After cloning, the assistant explicitly follows the shared [perpetual-hub-dex-launch skill](https://github.com/orbs-network/agent-skills/blob/master/skills/perpetual-hub-dex-launch/SKILL.md). The shared agent-skills repository maintains the procedure; read its linked references as well.
