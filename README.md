# Did it go through?

[Try the simulator](https://jefftrojan.github.io/did-it-go-through/dist/) · [Network manifest](https://jefftrojan.github.io/did-it-go-through/dist/agent-manifest.json) · [Recovery SDK](dist/recovery.js)

![A Great Lakes coach between Kigali and Kampala](dist/route.svg)

A bus booking has three outcomes from the passenger's perspective. It worked, it failed, or the connection disappeared before they could tell. Through handles that last case.

## Try it in a minute

1. Keep **After ticket issuance** selected. Review the booking and approve the simulated charge.
2. Reload the page while the ticket is unverified. The browser has retained the original operation ID.
3. Select **Recover booking**. The browser checks the payment and ticket independently. Compare their receipt IDs in **View records**.
4. Start another simulation using **After payment**. The wallet has a charge but the operator has no ticket. Approve issuing the ticket against that receipt for zero additional RWF.
5. Try **During verification**. The first check deliberately withholds the wallet response. The only safe next step is to read again.

Everything here is fictional. No money, real reservations, personal details or external accounts are required.

## Run locally

Node.js 24+, no npm install. From the project root run

```sh
node --test tests/*.test.mjs
node server.mjs
```

Open http://127.0.0.1:4173. The wallet and ticket office have their own origins on 4174 and 4175, backed by separate SQLite databases under .records. Copy an operation ID into either provider's page to inspect its record. The operator contacts the wallet over HTTP and destroys the response socket after the selected commit. The browser never retries that POST. Run only on loopback. Set PORT to change the first of the three consecutive ports.

The GitHub Pages build uses two browser IndexedDB databases and a module worker that drops the business reply after commit. Provider pages share the same origin in this edition. Clearing site data clears these records. A downloadable single-file edition can be made with `node tools/standalone.mjs`. It uses localStorage and the same read-only decision rules without the network runtime.

## Agent network

The [Neuro SAN graph](dist/through.network.json) runs in the visitor's browser with the [Cognizant reference runtime](https://github.com/cognizant-ai-labs/agentic-web). A front agent delegates to a payment reader and a ticket reader. The default planner selects read tools deterministically without an LLM. Agent settings allow a voluntary Otari API key in memory for live tool selection. Only statuses enter the model context. The executable rule checks the original intent and both provider responses independently of generated text. A caller may read the public policy using the action bridge. Private operation lookups stay local to each site.

### Recovery contract

```js
import { recover } from './dist/recovery.js';
const {state, payment, ticket} = await recover(intent, {
  payment: readWalletByIntent,
  ticket: readTicketOfficeByIntent
});
```

Provide functions conforming to [the TypeScript definitions](dist/recovery.d.ts). Return null for unavailable evidence and a positive 'none' ticket record only after a successful absence check. See [tests](tests/recovery.test.mjs) for adapters. Recovery has no charge capability.

| Evidence | Decision |
| --- | --- |
| Same operation, trip, fare, one settled charge, one ticket and matching receipt | confirmed |
| One settled charge and confirmed absence of a ticket | paid, offer ticket-only issuance |
| Explicit decline and confirmed absence | declined |
| Either record unavailable | unknown, block writes |
| Contradictory records | conflict, require review |

Idempotency applies per operation ID. Distinct simulations have separate inventory. The sandbox has no production authentication or merchant settlement, and assumes honest provider ledgers. A new operation on another device is outside the guarantee. Do not use these adapters with real funds.

## Verification

The in-page Developer kit runs 500 synthetic cases in memory. The automated suite also exercises the reference runtime, SQLite handlers, conflicting inputs, timeouts and a journal restart. These checks are designed for correctness, not throughput measurement.

## License

Apache-2.0. See LICENSE and NOTICE for the reference runtime attribution.

## Calling Through from another agentic site

Link the peer network at `https://jefftrojan.github.io/did-it-go-through/dist/through`. The action bridge shares two read-only actions, `recovery_policy` and `classify_evidence`. The latter accepts redacted caller observations, for example

```json
{
  "wallet": "settled", "operator": "none",
  "charges": 1, "tickets": 0,
  "detailsMatch": true, "receiptPresent": true,
  "receiptMatches": false, "ticketPresent": false
}
```

This returns the state `paid` and `automaticRetry: false`. The caller owns the comparison and evidence. This classification does not attest to the accuracy of the caller's records. Never pass operation IDs, ticket numbers, receipts or passenger names to the public classifier.
