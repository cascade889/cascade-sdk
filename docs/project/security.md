# Security

## Reporting

Report vulnerabilities privately through GitHub's "Report a vulnerability" button on this repository's Security tab.
Do not open a public issue. Include the version or commit, the steps to reproduce and the impact, and no keys or secrets.

## Scope

- The SDK signs only through the `Signer` you inject; it never reads or stores keys.
- Call graphs and traces are untrusted input. A graph only validates against the payer's own service registry, and
  shares come from the payer's policy, never from the graph.
- Before submitting, the client checks that the RPC node's network passphrase matches the configuration.
- Not audited. Testnet and local networks only until it has been reviewed.

The contract's own policy is in its repository's
[SECURITY.md](https://github.com/cascade889/cascade-contract/blob/main/SECURITY.md).

## More detail

- [Threat model](../security/threat-model.md): assets, actors, threats, mitigations and residual risks.
- [Reviewers and security reviewers](../guides/reviewers.md): guarantees mapped to code and tests.
- [Limitations](../limitations.md): known gaps stated plainly.
