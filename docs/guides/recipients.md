# Recipients and relayers

A recipient calls `claim(plan_id, recipient)`, or any account can relay it and pay the fee. The funds always go to the
stored recipient in the stored amount. `claimWithReconciliation` reads the confirmed plan first and does nothing if the
share is already paid.

Unclaimed shares stay claimable. Anyone can call `extend_plan` to extend the storage lifetime of a plan; if an entry was
archived, restore it with the standard restore operation before claiming.
