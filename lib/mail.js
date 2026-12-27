/** Emails a wish, with its tune attached as a sound file. */
import nodemailer from "nodemailer";
import { BadRequest } from "./http.js";

const settings = () => {
  const { MAIL_USER: user, MAIL_PASSWORD: password, MAIL_HOST: host = "smtp.gmail.com", MAIL_PORT: port = "465" } = process.env;
  // Google shows app passwords in groups of four with spaces between them.
  return user && password ? { user, pass: password.replace(/\s/g, ""), host, port: Number(port) } : null;
};

const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = ({ name, text, from }) => `<!doctype html>
<html lang="en"><body style="margin:0;padding:32px 16px;background:#6d0f1a;font-family:'Trebuchet MS',Arial,sans-serif">
<div style="max-width:460px;margin:0 auto;padding:32px 28px;border-top:6px solid #f2c14e;border-radius:8px;background:#fff4dc;color:#12281f">
<p style="margin:0 0 20px;font-size:22px;line-height:1.45">${escape(text)}</p>
<p style="margin:0;font:bold 26px Georgia,serif;color:#a81e2d">${escape(name)}</p>
<p style="margin:24px 0 0;font-size:15px;line-height:1.5">Open the attached sound file to hear the tune that comes with this wish.<br>Reply to this email to write back to ${escape(from)}.</p>
</div></body></html>`;

export const mailReady = () => Boolean(settings());

/** The site's own mailbox sends the email, and replies go to the visitor. */
export async function sendWish({ name, text, from, to, sound }) {
  const mailbox = settings();
  if (!mailbox) throw new BadRequest("This site's email isn't set up yet. Clear both email boxes to hang the wish without sending it.", 503);
  const { user, pass, host, port } = mailbox;
  const transport = nodemailer.createTransport({
    host, port, secure: port === 465, requireTLS: port === 587, auth: { user, pass },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
  });
  try {
    await transport.sendMail({
      from: { name: `${name} via Christmas Land`, address: user },
      replyTo: { name, address: from },
      to: { name: "", address: to },
      subject: `${name} sent you a Christmas wish`,
      text: `${text}\n\n${name}\n\nOpen the attached sound file to hear the tune that comes with this wish.\nReply to this email to write back to ${from}.`,
      html: page({ name, text, from }),
      attachments: [{ filename: "christmas-tune.wav", content: sound, contentType: "audio/wav" }],
    });
  } catch (error) {
    console.error("Email failed:", error.code, error.responseCode ?? "");
    if (error.code === "EAUTH") throw new BadRequest("This site's email login was refused, so the wish wasn't sent.", 503);
    throw new BadRequest("The email couldn't be sent, so the wish wasn't hung. Check the address and try again.", 502);
  } finally {
    transport.close();
  }
}
