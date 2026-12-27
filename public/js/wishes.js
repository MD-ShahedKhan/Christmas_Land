/** Wishes: loads everyone's from the API and hangs new ones. */
import { playTune } from "./sounds.js";
import { describe } from "./soundboard.js";

const $ = (selector) => document.querySelector(selector);
const form = $("#wish-form"), list = $("#wishes"), state = $("#wishes-state");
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
    const { wishes } = await api();
    list.replaceChildren(...wishes.map(tag));
    state.textContent = wishes.length ? "" : "No wishes yet. Hang the first one.";
  } catch (error) {
    state.textContent = `Wishes can't be shown right now. ${error.message}`;
  }
}

document.addEventListener("tune", ({ detail }) => {
  tune = detail;
  $("#attached").textContent = tune.length ? `Your tune goes with it: ${describe(tune)}.` : "Want music with it? Record a tune on the soundboard first.";
});

form.elements.text.addEventListener("input", () => { $("#left").textContent = `${140 - form.elements.text.value.length} characters left`; });

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = form.querySelector("button"), result = $("#wish-result");
  button.disabled = true;
  result.textContent = "Hanging your wish.";
  try {
    const { wish } = await api({ method: "POST", body: JSON.stringify({ name: form.elements.name.value, text: form.elements.text.value, tune }) });
    list.prepend(tag(wish));
    state.textContent = "";
    form.elements.text.value = "";
    $("#left").textContent = "140 characters left";
    result.textContent = "Your wish is up.";
  } catch (error) {
    result.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

load();
document.addEventListener("visibilitychange", () => document.hidden || load());
