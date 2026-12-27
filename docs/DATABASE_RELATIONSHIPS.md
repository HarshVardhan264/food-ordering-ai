# Database relationships — working draft

`users 1—N addresses`, `users 1—1 active carts`, `restaurants 1—N dishes`, `users 1—N confirmations`, `users 1—N orders`, `confirmations 1—0..1 orders`, `orders 1—N order_events`, `users 1—N conversations 1—N messages`, `orders 1—0..1 feedback`, `users 1—N sessions`. Every private child carries `ownerId` and queries include that predicate; a reference alone is not authorization.

Cart embeds current dish references and quantities; preview and order embed immutable price, address, constraints and item snapshots. Catalogue identity is preserved in stable IDs. Cross-collection validity is checked by services because MongoDB references do not enforce foreign keys. See [schema](DATABASE_SCHEMA.md) and [dictionary](DATA_DICTIONARY.md). Actual source fields cannot be finalized before audit.
