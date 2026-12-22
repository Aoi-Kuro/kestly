// One of the 12 lanes the cron calls go round (see LANES in _shared/cadence.ts):
// the same sync, under another name, so each call starts a fresh worker.
import '../sync/index.ts';
