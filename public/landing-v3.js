// The scripts of the landing page: the report dialog and the storehouse.
import { mountKura } from "./kura-v3.js";
import { installReport } from "./report-v3.js";

installReport();
mountKura(document.getElementById("kura-stage"), { scroll: true });
