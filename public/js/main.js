import { setVolume } from "./audio.js";
import { player } from "./music.js";
import "./scene.js";
import "./soundboard.js";
import "./wishes.js";

const $ = (selector) => document.querySelector(selector);

function showPlayer() {
  $("#title").textContent = player.title;
  $("#play").setAttribute("aria-label", player.playing ? "Pause music" : "Play music");
  $("#start").textContent = player.playing ? "Pause the music" : "Play the music";
  document.body.classList.toggle("playing", player.playing);
}

player.onChange(showPlayer);
$("#play").addEventListener("click", player.toggle);
$("#start").addEventListener("click", player.toggle);
$("#previous").addEventListener("click", () => player.skip(-1));
$("#next").addEventListener("click", () => player.skip(1));
$("#music-volume").addEventListener("input", (event) => setVolume("music", Number(event.target.value)));
setInterval(() => { $("#progress").style.transform = `scaleX(${player.progress})`; }, 200);
showPlayer();

const today = new Date();
const year = today.getFullYear() + (today.getMonth() === 11 && today.getDate() > 25 ? 1 : 0);
const days = Math.round((Date.UTC(year, 11, 25) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 864e5);
$("#countdown").textContent = days ? `Christmas is in ${days} ${days === 1 ? "day" : "days"}.` : "Merry Christmas!";
