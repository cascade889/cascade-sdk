# Deployment (testnet and local)

> This page covers the [cascade-contract](https://github.com/cascade889/cascade-contract) repository. File paths and commands on it refer to that repository.

This page shows how to build and deploy the contract to a testnet or a local network. **Do not deploy to mainnet:** the contract is
unaudited.

## The short way

```sh
scripts/deploy-testnet.sh
```

The script builds the Wasm, creates an identity named `cascade-deployer` in the `stellar` CLI key store and funds it through
Friendbot if it does not exist, deploys with the native lumen's asset contract as the token, and calls `token` on the new contract to
check it. Progress goes to stderr; stdout holds two lines you can `source` or copy:

```
CASCADE_CONTRACT_ID=C...
CASCADE_TOKEN=C...
```

| Variable | Default | Meaning |
|---|---|---|
| `STELLAR_NETWORK` | `testnet` | Any other value is refused |
| `CASCADE_DEPLOYER` | `cascade-deployer` | Identity in the CLI key store that pays for the deployment |
| `CASCADE_TOKEN` | native lumen asset contract | SEP-41 token the deployment settles in |

The rest of this page does the same by hand.

`stellar contract build` and `deploy` need stellar-cli 30 or later for this soroban-sdk. With stellar-cli 30.0.1 the build gives a
Wasm of 10,678 bytes.

## Prerequisites

| Item | Version |
|---|---|
| Rust with target `wasm32v1-none` | 1.91 or later (`rustup target add wasm32v1-none`) |
| stellar-cli | 30 or later (CI uses 30.0.1) |
| A funded testnet identity | `stellar keys generate deployer --network testnet --fund` |
| The settlement token | A SEP-41 token contract id. For testing, the native lumen's Stellar Asset Contract |

## 1. Build

```sh
cd cascade-contract
stellar contract build
```

This writes `target/wasm32v1-none/release/cascade_contract.wasm`. Run the tests and the cost test first if you changed anything
([Development](https://github.com/cascade889/cascade-contract/blob/main/docs/development.md)).

## 2. Choose the token

The contract settles in exactly one token, fixed at deployment. For testnet with the native lumen:

```sh
export TOKEN=$(stellar contract id asset --asset native --network testnet)
echo $TOKEN
```

Printed on testnet: `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (derived from the asset and the network passphrase,
so it can be computed offline). For a classic asset, use `--asset CODE:ISSUER`; the Stellar Asset Contract for it must exist on the
network (deploy it with `stellar contract asset deploy` if it does not). For another SEP-41 token use its contract id. The
contract has been tested only with the Stellar Asset Contract; see [Cost](cost.md) and [Security](https://github.com/cascade889/cascade-contract/blob/main/docs/security.md).

## 3. Deploy with the constructor

The constructor takes the token address. Pass constructor arguments after `--`:

```sh
stellar contract deploy \
  --wasm target/wasm32v1-none/release/cascade_contract.wasm \
  --source-account deployer \
  --network testnet \
  --alias cascade \
  -- --token $TOKEN
```

The CLI prints the new contract id (`C...`). The `--alias` stores it in the CLI's local configuration (not in the repository)
so later commands can use `--id cascade`. Export the id for the SDK example:

```sh
export CASCADE_CONTRACT_ID=C...
```

## 4. Verify the deployment

```sh
stellar contract invoke --id $CASCADE_CONTRACT_ID --source-account deployer --network testnet -- token
stellar contract invoke --id $CASCADE_CONTRACT_ID --source-account deployer --network testnet -- max_recipients
stellar contract invoke --id $CASCADE_CONTRACT_ID --source-account deployer --network testnet -- outstanding
```

Expected: the token address you passed, `16`, and `0`. If `token` fails, the deployment did not run its constructor; redeploy.

Check the interface of the deployed contract against the [reference](https://github.com/cascade889/cascade-contract/blob/main/docs/reference.md): `stellar contract info interface` (or the
equivalent in your CLI version) lists the functions, types, errors and events embedded in the Wasm.

## 5. Try a plan

Follow the [Integration guide](integration.md), or run the SDK example from the SDK repository, which funds a plan to three
throwaway accounts and relays three claims:

```sh
CASCADE_CONTRACT_ID=C... npm run example
```

The example needs the deployment's token to be the native lumen (its balance check reads Horizon's native balances).

## Local network

Run the Stellar Quickstart container in local mode, point the CLI at it (`stellar network add` with the container's RPC URL and
passphrase, or the built-in `local` network), fund an identity with the local friendbot, and repeat steps 1 to 4 with
`--network local`. Use `Networks.STANDALONE` and `allowHttp: true` in the SDK. Local RPC endpoints are plain HTTP.

## After deployment

- Nothing in the contract can be changed: no admin, no upgrade, no token change. A new version is a new deployment with a new
  contract id and a separate plan namespace.
- Extend the instance TTL by calling any state-changing function, or `extend_plan` for a plan ([Storage and TTL](storage-and-ttl.md)).
- Record the contract id, token, network and Wasm hash somewhere your integrators can find them. Do not record secrets.
- Keep the deployer identity's secret in the CLI keystore or a key manager, not in files in a repository.
