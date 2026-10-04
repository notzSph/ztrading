# Sequence time contract

Sequence is defined on one invariant clock: `America/New_York` local wall time.

- The reference open, every legacy 31h30 increment, and the single 48h weekend skip are constructed in New York local wall time.
- Daylight-saving transitions do not move that declared local schedule. They only change conversion of a valid local wall time to its aware UTC instant.
- Ambiguous or nonexistent New York wall times are rejected; no offset is guessed and no later bar substitutes for a missing Sequence-open bar.
- UTC instants are used for storage, ordering, bar joins, and actual elapsed time-to-hit. Elapsed duration is distinct from the wall-clock schedule.
- A requested market calendar is independent coverage metadata. It may classify scheduled closures and missing active bars, but it never creates or moves Sequence opens.
- API clients may omit `sequence_timezone` or send the compatibility literal `America/New_York`; any other value is rejected.
