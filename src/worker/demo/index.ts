// Entry of the public demo Worker (wrangler.demo.toml). A Worker entry may
// export only handlers, so the code lives in handler.ts.
import { demoWorker } from "./handler.js";

export default demoWorker;
