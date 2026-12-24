import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { MAX_DAYS, dayValue } from "./admin-form-data-v3.js";
import { toast } from "./v3-feedback.js";
import { showHide } from "./v3-inputs.js";

// The form behind New drop, New share and both Settings tabs. A `kind` says what
// is different: its fields, its values and its address (admin-form-v3.js for
// drops, admin-share-form-v3.js for shares).

// ---- Fields ----

// `prefix` keeps the ids of the two forms apart; both can be in the page.
export function fields(prefix) {
  function control(tag, name, attrs = {}) {
    const el = h(tag, "t-body");
    const id = `${prefix}-${name}`;
    Object.assign(el, { id, name, ...attrs });
    el.setAttribute("aria-describedby", `${id}-err ${id}-hint`);
    return el;
  }

  function field(label, el, { icon, hint = "", after = [] } = {}) {
    const title = h("label", "t-label", label);
    title.htmlFor = el.id;
    const err = h("p", "a3-err t-caption");
    err.id = `${el.id}-err`;
    const note = h("p", "a3-hint t-caption", hint);
    note.id = `${el.id}-hint`;
    const box = h("div", "d3-field", title, h("div", "d3-input", ...(icon ? [i3(icon)] : []), el, ...after), err, note);
    box.dataset.field = el.name;
    return box;
  }

  const text = (name, label, attrs, more) => field(label, control("input", name, { type: "text", autocomplete: "off", ...attrs }), more);

  function toggle(name, label, { icon, hint } = {}) {
    const input = Object.assign(h("input"), { type: "checkbox", name, id: `${prefix}-${name}` });
    input.setAttribute("role", "switch");
    const words = hint ? h("span", "a3-switch-text", h("b", "t-label", label), h("span", "", hint)) : h("span", "", label);
    const row = h("label", "a3-switch t-body-small", ...(icon ? [i3(icon)] : []), words, h("span", "c-switch", input, h("span", "c-switch-track")));
    row.dataset.field = name;
    return row;
  }

  function access(legend) {
    const option = ([value, icon, label, rest = ""]) => h("label", "", Object.assign(h("input"), { type: "radio", name: "access", value }), i3(icon), h("span", "", label, h("span", "a3-rest", rest)));
    return h("fieldset", "a3-seg a3-access", h("legend", "a3-sr", legend), ...[["anyone", "globe", "Anyone"], ["pin", "key", "Password"], ["google", "user", "Google", " sign-in"]].map(option));
  }

  function password() {
    const eye = h("button", "d3-eye", i3("eye"));
    eye.type = "button";
    eye.setAttribute("aria-label", "Show the password");
    eye.setAttribute("aria-pressed", "false");
    const box = text("pin", "Password", { type: "password", autocomplete: "new-password", maxLength: 80 }, { icon: "key", hint: "Guests type this once per device.", after: [eye] });
    showHide(eye, () => $(`${prefix}-pin`));
    return box;
  }

  function select(name, label, options, more) {
    const el = control("select", name);
    for (const [value, words] of options) el.append(Object.assign(h("option", "", words), { value }));
    return field(label, el, more);
  }

  return {
    control, field, text, toggle, access, password, select,
    closes(word) {
      const never = Object.assign(h("button", "a3-never t-label", "Keep open"), { type: "button" });
      never.addEventListener("click", () => {
        const input = $(`${prefix}-closes`);
        input.value = "";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.focus();
      });
      return text("closes", "Closes on", { type: "date" }, { icon: "calendar", after: [never], hint: `Open through this day, at most ${MAX_DAYS} days ahead. Empty: the ${word} has no closing date.` });
    },
    slug: () => text("slug", "Link address", { maxLength: 60, placeholder: "Made for you if empty" }, { icon: "link", hint: "The last part of the link. It can’t be changed later." }),
    url: (name, label, icon) => text(name, label, { type: "url", placeholder: "https://" }, { icon }),
    colour: (name, label) => text(name, label, { type: "color" }, { after: [h("span", "a3-hex t-body-small")] }),
  };
}

// ---- The form ----

const same = (a, b) => JSON.stringify({ ...a, pin: "" }) === JSON.stringify({ ...b, pin: "" });

// What was typed survives a sign-in, which reloads the page. The password is never stored.
// A browser that blocks storage loses only the draft; the form still works.
function stored(use) {
  try {
    return use(sessionStorage);
  } catch (error) {
    console.warn("no draft", error.message);
    return null;
  }
}

// kind: { id, prefix, word, base, sections(ui, form tools), newOnly, blank, from, problems, toBody, paint, guest, agree }
export function makeForm(kind) {
  const { prefix } = kind;
  const DRAFT = `a3-draft-${kind.word}`;
  let link = null; // what is being changed, null for a new one
  let owner = () => ""; // known once the overview has loaded
  let saved = null; // told about a finished save
  let jumped = 0; // the last parts cannot scroll to the top, so a click wins over the scroll position
  let start = null; // the values the form opened with
  let mounted = 0; // a save that ends after the form moved on must not touch it

  const sections = kind.sections(fields(prefix), { changed: () => changed(), link: () => link, form: () => form });
  const nav = h("nav", "a3-form-nav");
  nav.setAttribute("aria-label", "Parts of the form");
  const alertBox = h("div", "a3-form-alert");
  const save = h("button", "c-button is-primary", i3("check"), h("span", "", "Save changes"));
  save.type = "submit";
  const parts = new Map(sections.map(([id, title, , kids]) => [id, h("section", "a3-panel a3-form-part", h("h2", "t-heading", title), ...kids)]));
  const form = h("form", "a3-form", nav, h("div", "a3-form-main", alertBox, ...parts.values(), h("div", "a3-form-foot", save)), h("aside", "a3-guest"));
  form.id = kind.id;
  form.noValidate = true;
  for (const [id, title, icon] of sections) {
    parts.get(id).dataset.part = id;
    const jump = h("button", "", i3(icon), h("span", "", title), h("i", "a3-dot"));
    jump.type = "button";
    jump.dataset.part = id;
    jump.addEventListener("click", () => {
      parts.get(id).scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      current(id);
      jumped = Date.now();
    });
    nav.append(jump);
  }

  // ---- Values ----

  function read() {
    const out = {};
    for (const [k, v] of Object.entries(kind.blank())) out[k] = typeof v === "boolean" ? form.elements[k].checked : form.elements[k].value;
    return out;
  }

  function fill(values) {
    for (const [k, v] of Object.entries(values)) {
      if (!form.elements[k]) continue; // a draft from before a field went away
      if (typeof v === "boolean") form.elements[k].checked = v;
      else form.elements[k].value = v;
    }
  }

  const draft = () => stored((box) => JSON.parse(box.getItem(DRAFT)));
  const dropDraft = () => stored((box) => box.removeItem(DRAFT));
  function keep(values) {
    if (same(values, start)) dropDraft();
    else stored((box) => box.setItem(DRAFT, JSON.stringify({ slug: link?.slug || "", values: { ...values, pin: "" } })));
  }

  // ---- Painting ----

  function current(id) {
    for (const b of nav.children) b.toggleAttribute("aria-current", b.dataset.part === id);
  }

  function note(type, icon, message, action, run) {
    const kids = [i3(icon, "c-notice__icon"), h("span", "c-notice__text", message)];
    if (action) {
      const b = h("button", "c-notice__action", action);
      b.type = "button";
      b.addEventListener("click", run);
      kids.push(b);
    }
    const box = h("div", `c-notice is-${type}`, ...kids);
    box.setAttribute("role", type === "err" ? "alert" : "status");
    alertBox.replaceChildren(box);
  }

  function showProblems(found) {
    for (const box of form.querySelectorAll("[data-field]")) {
      const err = box.querySelector(".a3-err");
      if (!err) continue;
      const message = found[box.dataset.field] || "";
      err.replaceChildren(...(message ? [i3("alert"), message] : []));
      box.classList.toggle("is-wrong", !!message);
      $(`${prefix}-${box.dataset.field}`).setAttribute("aria-invalid", !!message);
    }
    for (const b of nav.children) b.classList.toggle("is-wrong", !!parts.get(b.dataset.part).querySelector(".is-wrong"));
    const first = form.querySelector(".is-wrong[data-field]");
    if (!first) return;
    first.closest("details")?.setAttribute("open", "");
    $(`${prefix}-${first.dataset.field}`).focus();
  }

  const show = (name, on) => (form.querySelector(`[data-field=${name}]`).hidden = !on);

  function paint(v) {
    show("both", v.access === "google");
    show("pin", v.access === "pin" || (v.access === "google" && v.both));
    form.elements.pin.placeholder = link?.hasPin ? "Leave empty to keep the current one" : "";
    for (const el of form.querySelectorAll("[type=color]")) el.nextElementSibling.textContent = el.value.toUpperCase();
    kind.paint(v, { form, link, show });
    const guest = kind.guest(v, owner());
    guest.setAttribute("aria-hidden", "true");
    form.lastElementChild.replaceChildren(h("p", "t-caption", "Guests see"), guest);
  }

  function changed() {
    const v = read();
    paint(v);
    keep(v);
  }

  // ---- Opening and saving ----

  function mount(slot, options) {
    ({ link = null, owner, saved } = options);
    mounted += 1;
    busy(false);
    slot.replaceChildren(form);
    form.classList.toggle("is-edit", !!link);
    for (const name of kind.newOnly) show(name, !link);
    save.lastChild.textContent = link ? "Save changes" : `Create ${kind.word} link`;
    start = link ? kind.from(link) : kind.blank();
    Object.assign(form.elements.closes, { min: dayValue(Date.now()), max: dayValue(Date.now() + MAX_DAYS * 86400_000) });
    const old = draft();
    const mine = old?.slug === (link?.slug || "") && !options.prefill;
    showProblems({});
    alertBox.replaceChildren();
    fill(start);
    start = read();
    if (mine) fill(old.values);
    if (options.prefill) {
      fill({ ...start, ...options.prefill });
      if (old?.slug === "") note("neutral", "info", `A ${kind.word} you started earlier is kept until you change something here.`, "Open that one", () => mount(slot, { ...options, prefill: null }));
    }
    if (mine) note("neutral", "info", "What you typed earlier is still here. A password has to be typed again.", "Start over", () => { dropDraft(); mount(slot, options); });
    current(sections[0][0]);
    paint(read());
  }

  const busy = (on) => {
    for (const b of document.querySelectorAll(`#${kind.id} [type=submit], [form="${kind.id}"]`)) b.disabled = on;
    form.inert = on; // what is typed during a save would be lost
  };

  function failed(error) {
    if (error.status === 409) return showProblems({ slug: `Another ${kind.word} already uses this address.` });
    note("err", "alert", error.status === 400 ? `Not saved: ${error.message}.` : "Couldn’t save. What you typed is still here.");
    alertBox.scrollIntoView({ block: "center" });
  }

  async function submit() {
    const v = read();
    const wrong = kind.problems(v, link);
    showProblems(wrong);
    if (Object.keys(wrong).length) return;
    const body = kind.toBody(v, link, link && start);
    if (!Object.keys(body).length) return toast("Nothing was changed.", { kind: "info" });
    if (kind.agree && !(await kind.agree(body, v))) return;
    alertBox.replaceChildren();
    const mine = mounted;
    const of = link?.slug || "";
    const done = saved;
    const focused = document.activeElement;
    busy(true);
    let answer;
    try {
      answer = of ? await api(`${kind.base}/${encodeURIComponent(of)}`, "PATCH", body) : await api(kind.base, "POST", body);
    } catch (error) {
      if (mine !== mounted) return toast(`Couldn’t save “${v.label.trim()}”.`, { kind: "error" });
      busy(false);
      focused?.focus();
      return failed(error);
    }
    if (mine === mounted) busy(false);
    if (draft()?.slug === of) dropDraft();
    done(answer, v, body);
  }

  // The part at the top of the window is the current one.
  const watch = new IntersectionObserver((seen) => {
    const top = seen.filter((x) => x.isIntersecting).at(-1);
    if (top && Date.now() - jumped > 1000) current(top.target.dataset.part);
  }, { rootMargin: "-104px 0px -70% 0px" });
  for (const part of parts.values()) watch.observe(part);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submit().catch(() => {});
  });
  form.addEventListener("input", changed);
  form.addEventListener("focusin", (event) => {
    const part = event.target.closest(".a3-form-part");
    if (part) current(part.dataset.part);
  });

  return { id: kind.id, mount, dropDraft, hasDraft: () => draft()?.slug === "", repaint: () => paint(read()) };
}

// What a guest meets first, drawn small next to the form. `look` is "is-station" for a drop.
export function guestCard({ name, caption, title, action, locked, label, look = "" }) {
  return h("div", `a3-guest-card ${look}`, h("div", "a3-guest-owner", h("span", "c-avatar", name.charAt(0).toUpperCase()), h("span", "", h("b", "t-label", label.trim() || "Your title"), h("span", "t-caption", caption))),
    h("b", "t-heading", title), ...(locked ? [h("i", "a3-guest-input")] : []), h("i", "a3-guest-button t-label", action));
}
