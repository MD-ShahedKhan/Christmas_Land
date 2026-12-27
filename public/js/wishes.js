/** Wishes: loads everyone's from the API and hangs new ones. */
import { tuneToWav } from "./recording.js";
import { playTune } from "./sounds.js";
import { describe } from "./soundboard.js";

const $ = (selector) => document.querySelector(selector);
const form = $("#wish-form"), list = $("#wishes"), state = $("#wishes-state");
const DEFAULT_TUNE = [["bells", 0]]; // goes with an email when nothing was recorded
let tune = [];

/** Builds elements with textContent, so a wish can never add HTML to the page. */
function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function tag(wish) {
  const item = el("li", "tag"), card = el("div", "card");
  card.append(el("p", "wish", wish.text), el("p", "from", wish.name));
  if (wish.tune.length) {
    const button = el("button", "play-tune", "Play their tune");
    button.setAttribute("aria-label", `Play the tune from ${wish.name}: ${describe(wish.tune)}`);
    button.addEventListener("click", () => playTune(wish.tune));
    card.append(button);
  }
  item.append(card);
  return item;
}

async function api(options) {
  const response = await fetch("/api/wishes", options).catch(() => {
    throw new Error("Can't reach the server. Check your connection and try again.");
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "The server didn't answer. Please try again.");
  return body;
}

async function load() {
  try {
    const { wishes, email } = await api();
    // The email boxes show only when the site has a mailbox to send from.
    for (const part of document.querySelectorAll(".email-only")) part.hidden = !email;
    list.replaceChildren(...wishes.map(tag));
    state.textContent = wishes.length ? "" : "No wishes yet. Hang the first one.";
  } catch (error) {
    state.textContent = `Wishes can't be shown right now. ${error.message}`;
  }
}

/** Keeps the form's wording in step with the email boxes and the recorded tune. */
function showForm() {
  const { from, to } = form.elements;
  const emailing = Boolean(from.value.trim() || to.value.trim());
  from.required = to.required = emailing;
  form.querySelector("button").textContent = emailing ? "Send my wish" : "Hang my wish";
  $("#attached").textContent = tune.length ? `Your tune goes with it: ${describe(tune)}.`
    : emailing ? "Hand bells go with it. Record a tune on the soundboard to send your own."
    : "Want music with it? Record a tune on the soundboard first.";
}
form.addEventListener("input", showForm);
document.addEventListener("tune", ({ detail }) => {
  tune = detail;
  showForm();
});

form.elements.text.addEventListener("input", () => { $("#left").textContent = `${140 - form.elements.text.value.length} characters left`; });

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector("button"), result = $("#wish-result");
  const { name, text, from, to } = form.elements;
  const address = to.value.trim();
  const body = { name: name.value, text: text.value, tune };
  button.disabled = true;
  result.textContent = address ? "Sending your wish." : "Hanging your wish.";
  try {
    if (address) Object.assign(body, { from: from.value, to: address, sound: await tuneToWav(tune.length ? tune : DEFAULT_TUNE) });
    const { wish } = await api({ method: "POST", body: JSON.stringify(body) });
    list.prepend(tag(wish));
    state.textContent = "";
    text.value = "";
    to.value = "";
    showForm();
    $("#left").textContent = "140 characters left";
    result.textContent = address ? `Sent to ${address} with its sound.` : "Your wish is up.";
  } catch (error) {
    result.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

showForm();
load();
document.addEventListener("visibilitychange", () => document.hidden || load());
