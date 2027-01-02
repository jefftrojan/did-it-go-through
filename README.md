# Through · Transaction recovery for AI agents

**Your agent submitted a payment. The connection dropped. Did it go through?**

The payment provider may have charged the customer before the response disappeared. Retrying could charge them twice. Reporting success could leave them paying for something they never received.

Through is an open-source toolkit for developers building agents that spend money on a user's behalf. It checks what the payment provider recorded and what the other service delivered. The agent can then tell the user what happened, ask for approval to finish a missing step, or explain what it still can't verify.

[Try the recovery simulator](https://jefftrojan.github.io/did-it-go-through/dist/) · [Read the decision rules](dist/recovery.js) · [Explore the agent manifest](https://jefftrojan.github.io/did-it-go-through/dist/agent-manifest.json)

## Who it's for

- **Agent developers** who need to resume an interrupted task after a timeout, tab closure, or browser restart.
- **Payments and commerce teams** who need to distinguish a settled charge from a fulfilled order.
- **Platform engineers** who want to test what an agent does when a service saves a change and the confirmation never arrives.

Consider an agent renewing a subscription. The invoice is paid, but the customer still sees a free account. If the access service confirms that no upgrade exists, the next step is to investigate or complete activation against the existing receipt. If the access service is offline, the agent has to wait. **Those two cases look identical to the customer and require different responses.**

## How recovery works

Before sending a request, the application saves the details the user approved and a unique operation ID. After an interruption, the recovery agent uses that same ID to read both records. Deterministic rules compare the details, counts, and receipt. The recovery agent has no tool for charging the customer.

| What the records show | Result | Next step |
| --- | --- | --- |
| One settled payment and one matching fulfillment | `confirmed` | Show the existing result |
| One settled payment and verified absence of fulfillment | `paid` | Request approval to finish only the missing step |
| Explicit decline, zero charges, and no fulfillment | `declined` | Report the decline |
| A required record is unavailable | `unknown` | Keep writes blocked and check again later |
| Records disagree or show duplicates | `conflict` | Stop for human review |

## Use the classifier in another workflow

The [classifier](dist/recovery.js) works with counts and match flags. The current API uses the simulator's field names. In a subscription workflow, `operator` represents the access service, `tickets` counts activations for this operation, and `ticketPresent` indicates whether an activation reference exists.

Run this example from the repository root with Node.js 24 or later.

```js
import { classify } from './dist/recovery.js'

const renewal = {
  wallet: 'settled',
  charges: 1,
  receiptPresent: true,
  operator: 'none',       // The service confirmed no activation for this renewal.
  tickets: 0,
  ticketPresent: false,
  detailsMatch: true,     // The caller checked the account, plan, amount and operation.
  receiptMatches: false   // No activation exists to match against the receipt.
}

console.log(classify(renewal))                            // paid
console.log(classify({ ...renewal, operator: 'unknown' })) // unknown
```

Use `none` only when the provider can establish absence. A timeout or a stale lookup should yield `unknown`. For an online store, the second record could be an order. Supply the lookups and comparison logic for your domain. The classifier assumes one charge and one fulfillment per operation. Split payments, partial deliveries, and refunds need their own rules.

## Try a lost confirmation

[Open the sandbox](https://jefftrojan.github.io/did-it-go-through/dist/). All three workflows use simulated records. They require no real money, accounts, or API keys.

| Choose a workflow | What the agent checks after payment | What it can offer if that step is missing |
| --- | --- | --- |
| Subscription | Activation for the approved workspace, plan and access period | Activate the plan against the original receipt |
| Mobile top-up | Data credit for the selected recipient, bundle and validity period | Credit the bundle without a second payment |
| Travel | Ticket for the original route, date, time and seat | Issue the ticket against the original receipt |

1. On **Subscription**, leave **After activation** selected. Choose **Review renewal** and approve the simulated payment.
2. Reload the page after the connection drops. Choose **Recover transaction**, then **View records**. Compare the receipts and check that there is still only one charge.
3. Switch to **Mobile top-up**. Select **After payment** and run the simulation. After recovery, choose **Review top-up** and approve the missing credit for **0 RWF**.
4. Try **During verification** in any workflow. One provider is unreachable on the first check. The agent waits for evidence before offering a next step.

Switching workflows preserves pending operations. Each workflow has its own details and fulfillment reference. The [typed adapters](dist/recovery.d.ts) retain the original `ticket` field name for fulfillment so existing callers and saved records keep working.

## Integrate with the agent network

The [Neuro SAN graph](dist/through.network.json) runs in the browser using the [Cognizant reference runtime](https://github.com/cognizant-ai-labs/agentic-web). A coordinator delegates to two read-only agents. The default planner selects tools without an LLM. An optional Otari key stays in memory for model-based tool selection. The readers return statuses to the planner, and local code checks the full records independently of model output.

### Local recovery API

```js
import { recover } from './dist/recovery.js'

const { state, payment, ticket } = await recover(intent, {
  payment: readWalletByIntent,
  ticket: readFulfillmentByIntent
})
```

Supply the saved intent and two read functions that follow the [TypeScript definitions](dist/recovery.d.ts). Return `null` for unavailable evidence. See the [recovery tests](tests/recovery.test.mjs) for examples.

### Calling Through from another agentic site

Link the peer network at `https://jefftrojan.github.io/did-it-go-through/dist/through`. The [action bridge](dist/site-actions.js) exposes two read-only actions.

- `recovery_policy` explains the decision rules.
- `classify_evidence` accepts the same fields as the renewal example and returns a state with `automaticRetry: false` and `source: "caller-supplied"`.

The caller verifies its own records. Keep identifiers, receipts, names, and other private details on the caller's site. The bridge cannot look up or authenticate those records.

## Run locally

With Node.js 24 or later, run these commands from the project root. No dependency installation is required for the server or unit tests.

```sh
node --test tests/*.test.mjs
node server.mjs
```

Open [localhost](http://127.0.0.1:4173). The two providers run on ports 4174 and 4175 with separate SQLite databases under `.records`. Copy an operation ID into either provider page to inspect the record. The server can close the HTTP connection after committing a change. Run only on loopback. Set `PORT` to change the first of the three consecutive ports.

On GitHub Pages, a worker drops the response after writing to browser storage. The providers use separate IndexedDB databases on one origin. Clearing site data removes the records. To build a standalone HTML edition, run `node tools/standalone.mjs`. It uses localStorage and the same decision rules without the agent runtime.

## Testing and limits

The simulator's **Developer kit** runs 500 synthetic cases across the three workflows in memory. The [test suite](tests) covers duplicate deliveries, conflicting evidence, timeouts, restart recovery, agent tools, and browser flows. These tests check correctness under the simulated conditions.

Duplicate protection applies to a single operation ID. A fresh operation on a different device can still repeat a purchase. The sandbox assumes honest providers and omits production authentication and settlement. Keep the demo adapters away from real funds.

## License

[Apache-2.0](LICENSE). See [NOTICE](NOTICE) for runtime attribution.
