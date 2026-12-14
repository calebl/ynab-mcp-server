// Entry of the public demo Worker (wrangler.demo.toml). A Worker entry may
// export only handlers, so the code lives in handler.ts.
import { demoWorker } from "./handler.js";
import { prepareDemo } from "./server.js";

// Done while Cloudflare loads the Worker, so a new isolate's first request
// stays light (see prepareDemo).
prepareDemo();

export default demoWorker;
