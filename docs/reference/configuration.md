# Configuration

## Library configuration

The SDK reads no files and no environment variables. All configuration is the `CascadeConfig` object passed to `CascadeClient`
(see [Client](client.md#cascadeconfig)) and the `Signer` you inject.

| Setting | Where | Type | Default | Notes |
|---|---|---|---|---|
| RPC URL | `CascadeConfig.rpcUrl` | string | none (required) | HTTPS unless `allowHttp` |
| Network passphrase | `CascadeConfig.networkPassphrase` | string | none (required) | `Networks.TESTNET` = `Test SDF Network ; September 2015`; `Networks.STANDALONE` = `Standalone Network ; February 2017` |
| Contract id | `CascadeConfig.contractId` | string | none (required) | `C...` of the deployment |
| Allow plain HTTP | `CascadeConfig.allowHttp` | boolean | `false` | Only for local nodes |
| Submission timeout | `signAndSubmit(tx, signer, timeoutMs)` | number (ms) | 60,000 | Polls once per second |
| Attempts | `fundWithReconciliation` / `claimWithReconciliation` `opts.maxAttempts` | number | 3 | Number of submissions |
| Display decimals | `summarizePlan(plan, decimals)` | number | 7 | Presentation only |

Fixed values in the code: the transaction fee is `BASE_FEE` (100 stroops) plus the simulated resource fee, the transaction
timeout is 60 seconds (`setTimeout(60)`), and the recipient cap is 16.

## Environment variables

Only `examples/three-agents.ts` reads them. They are also listed in `.env.example` (names and testnet defaults only):

| Variable | Used by | Default | Meaning |
|---|---|---|---|
| `CASCADE_CONTRACT_ID` | example | none; the example throws if unset | A Cascade contract on testnet whose token is the native lumen Stellar Asset Contract |
| `CASCADE_RPC_URL` | example | `https://soroban-testnet.stellar.org` | Stellar RPC endpoint |
| `CASCADE_HORIZON_URL` | example | `https://horizon-testnet.stellar.org` | Horizon endpoint for balance checks |

The example uses Friendbot (`https://friendbot.stellar.org`) to fund the throwaway accounts it generates, and the testnet
network passphrase (`Networks.TESTNET`). Nothing in the example is configurable beyond the three variables.

## Contract deployment settings

The contract has one deployment-time setting: the constructor argument `token` (an address of a SEP-41 token contract).
It cannot be changed afterwards. See the contract repository's
[deployment guide](https://github.com/cascade889/cascade-contract/blob/main/docs/deployment.md). For the repository's own
`.env.example` in the contract repository, `CASCADE_SECRET` and `CASCADE_NETWORK` are placeholder names only; no code in that
repository reads them.

## Choosing network values

| Network | Passphrase constant | RPC | Notes |
|---|---|---|---|
| Testnet | `Networks.TESTNET` | Your provider's testnet RPC (the example defaults to `https://soroban-testnet.stellar.org`) | Friendbot funds accounts; the network is reset periodically |
| Local (Quickstart) | `Networks.STANDALONE` | `http://localhost:8000/rpc` is the usual local address, check your container's output | Requires `allowHttp: true` |
| Mainnet | `Networks.PUBLIC` | | Not supported by this release. Cascade is unaudited |
