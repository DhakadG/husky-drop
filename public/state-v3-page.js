import { installReport } from "./report-v3.js";
import { showState } from "./state-v3.js";

// state-v3.html is served for two things: a banned visitor on a link (403)
// and any address the site does not have (404). The path tells them apart.
const report = installReport();
showState(/^\/[ds]\//.test(location.pathname) ? "banned" : "missing", null, { report });
