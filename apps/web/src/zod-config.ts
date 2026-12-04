import { z } from "zod";

// The CSP forbids eval; without this, zod probes for it when each object schema is created and
// the browser logs every probe as a violation. Imported first, before any schema exists.
z.config({ jitless: true });
