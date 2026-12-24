// The guest page's side of drop-drive.js: what it does with the news of an upload.
import * as drive from "./drop-drive.js";
import { st, uploadingList } from "./drop-state.js";
import { setSent } from "./drop-queue.js";
import { schedulePaint } from "./drop-render.js";
import { crumb } from "./drop-report.js";
import { saveResumeRecord } from "./drop-resume.js";

const on = {
  speed: st.speed,
  moved: (bytes) => (st.moved += bytes),
  sent(item, bytes) {
    item.stat = "";
    setSent(item, bytes);
    schedulePaint();
  },
  named: saveResumeRecord,
  unnamed: (item) => crumb(`Drive has ${item.file.name}, but gave no ID`), // then only the record fails, and the row says so
};
export const putChunk = (item, offset) => drive.putChunk(item, offset, on);
export const probeOffset = (item) => drive.probeOffset(item, on);

// After another network or a sleeping computer: a request that says nothing for some seconds is dead.
export function nudge() {
  for (const item of uploadingList) item.xhr?.nudge?.();
}
