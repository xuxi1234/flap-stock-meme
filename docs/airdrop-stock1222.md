# December 22 Butterfly Stock airdrop

Prepared only: the owner must manually activate the workflow.

- Source: the two CSV files supplied in this conversation (151 team addresses + 320 retail addresses).
- Exact-address merge: 471 rows, one duplicate, 470 unique addresses; no sender self-address.
- Pinned CSV SHA-256: `2624cd3ff560ec693e401bd7b97edb372897c027ada249abd98e65271a799ad0`.
- Sender: `0x74a7D3198905C3b4BA53574C2DffEF3aa4e569aA`.
- BSC token: `0x4b112e1ed0c0cb332d2b39e5dae3bba882f67777`.
- Requested transfer: 0.1 token per address, 47 tokens total. Net receipt follows token contract taxation; no automatic top-up.
- Batch sizes: 100,100,100,100,70. Wait at least 3600 seconds after observing 12 confirmations before the next send.
- Manual workflow: `.github/workflows/airdrop-stock1222.yml`; choose main, 启动或继续空投, and check the confirmation box.
- Push events run tests and read-only checks only; they cannot sign or broadcast.
- The manual run processes all five sequential slots without another per-batch confirmation. Roughly four hours minimum after the first confirmed send, plus setup and network delays.
- Persistent journal: `automation/airdrop-stock1222-ledger/journal.json`. Never delete or reset this branch; resume uses the same batch IDs and saved transaction hashes.
- Wallet concurrency group: `flap-mint-acceptance-bsc56-79f8`, queue enabled, no cancellation of running tasks. Cooperating legacy workflows with the same group serialize wallet access.
- No aggregate gas budget; each transaction still requires enough BNB. A failed transaction or inconsistent state stops execution and preserves its checkpoint for investigation/resumption.
- Existing Secret: FLAP_MINT_PRIVATE_KEY only. RPC now uses two credential-free public BSC endpoints (BNB Chain and PublicNode); FLAP_BSC_RPC_URL is not read. Throttling and bounded read-only 429 backoff remain enabled. Private keys and signed raw transactions are never published.
