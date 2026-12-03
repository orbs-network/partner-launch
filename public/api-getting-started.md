# dPERPS API getting started

New portal integrations use the `global` Partner ID on the selected network. The Affiliate ID identifies the DEX for referral attribution.

## Prepare your setup

Choose **Integrate the trading API** during Perps setup. On Review, reuse the connected wallet’s existing Affiliate ID or confirm the suggested code. After submission, copy the API integration prompt for the exact code and numeric chain ID. Use those values even when the code differs from the DEX name.

## Send the Affiliate ID

Use the saved Affiliate ID as `code` and the lane’s routing ID as `partnerId` (`global` for new setups). Send the lane headers on all three requests.

1. Call `GET /api/v1/referrals/check/<code>?partnerId=<partnerId>`. Check the response’s `valid` flag. Skip self-referrals when `creatorAddress` matches the trading account wallet.
2. Read `GET /api/v1/referrals/user/<user>?partnerId=<partnerId>` for that wallet. If it already has a `linkedCode`, preserve it.
3. For an unlinked account whose owner consents, have the account wallet sign the lane’s EIP-712 `LinkReferralCode` message containing `partnerChainKeyHash`, `user`, `partnerId`, `code` and a fresh Unix timestamp in milliseconds. Send `partnerId`, `user`, `code`, `timestamp` and `signature` as JSON to `POST /api/v1/referrals/link`. Use the same values that the wallet signed.

A successful link returns HTTP 201. If the result is uncertain, read the wallet’s referral summary before retrying. Subsequent orders use the normal order schema.

## Public implementation references

These links point only to the [public frontend repository](https://github.com/orbs-network/perpetual-hub-frontend), which is the maintained reference for its current client contract:

- [API endpoints](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/src/config/apiEndpoints.ts): public REST base `https://perps-api.orbs.network` and WebSocket `wss://perps-api.orbs.network/ws`.
- [Request client](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/src/api/client.ts) and [partner-chain identity](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/src/utils/config.ts).
- [Login](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/src/api/auth.ts), [markets](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/src/api/markets.ts), [account reads](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/src/api/user.ts), and [orders](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/src/api/orders.ts).
- [Signing](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/src/utils/signing.ts), [EIP-712 domains](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/src/config/eip712.ts), and [WebSocket subscriptions](https://github.com/orbs-network/perpetual-hub-frontend/blob/main/src/hooks/useWebSocket.ts).

Read the current definitions before implementing requests; this quickstart does not replace the request types or the team's activation contract. It supplies no private backend code or operator credentials.

## Identify your partner and network

The public client sends `X-Partner-ID`, `X-Chain-ID`, and `X-Partner-Chain-Key`. For new portal setups the combined key is `global:<chainId>`. All three must describe the same activated partner-chain lane. A display name or a requested network is not proof that the lane is active.

For a read-only connectivity check, enter the numeric chain ID from your setup.

```sh
PARTNER_ID='global'
CHAIN_ID='YOUR_ACTIVATED_NUMERIC_CHAIN_ID'
curl --fail-with-body 'https://perps-api.orbs.network/api/v1/markets' \
  -H "X-Partner-ID: $PARTNER_ID" \
  -H "X-Chain-ID: $CHAIN_ID" \
  -H "X-Partner-Chain-Key: $PARTNER_ID:$CHAIN_ID"
```

These public identifiers select a lane; they are not authentication secrets. Handle unsupported-partner, unavailable-network and service errors explicitly instead of falling back to another partner's configuration.

Older workspaces with a separately assigned Partner ID should keep their confirmed lane and matching chain configuration. A legacy Partner ID alone supplies no referral code.

## Authentication and signing

Implement the trading client's current terms/session login and action signing from the public reference. Wallet ownership, session authorization, EIP-712 domain, chain, partner scope, timestamps and request data must match. Never reuse a portal signature as an order or login credential.

Keep wallet and session private keys out of frontend build variables, URLs, logs and shared setup files. A server integration still needs the correct authorized signatures; removing the browser does not remove protocol authentication. Use exact decimal strings and the current request types for quantities, prices and amounts. Do not infer numeric scales or copy display-rounded values into signed requests.

Begin with market and account reads. Test authenticated operations only in the environment and wallet authorized for that work. Backend/TEE validation remains authoritative for every trading decision.

## WebSocket authentication

The public client signs a `WebSocketAuth` request and sends a `SUBSCRIBE` message with channels, partner ID, numeric chain scope, combined partner-chain key, user, timestamp and signature. Follow the current official API documentation and source for authenticated streams.

## Activation and chain discovery

Obtain activated network, contract and collateral configuration from the agreed public discovery boundary or the team. Do not guess addresses or copy another partner's lane. Confirm the selected network is enabled in the global lane independently of referral registration. The requested revenue wallet, partner share and fee cap also remain pending team review.

Report connectivity, authentication and order/stream checks separately. When something is unavailable, retain the exact public error and ask the team to confirm lane activation or access policy. Do not publish signatures, keys, private configuration or full wallet payloads in bug reports.
