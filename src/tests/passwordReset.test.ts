import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildPasswordResetEmail,
  escapeHtml,
  PASSWORD_RESET_TTL_MINUTES,
} from "../modules/auth/password-reset-email.js";

describe("password reset email", () => {
  const resetUrl =
    "https://pixelmart-client-opal.vercel.app/api/auth/reset-password/token-123?callbackURL=%2Freset-password";

  it("escapes HTML special characters", () => {
    assert.equal(
      escapeHtml(`<img src="x" onerror='alert(1)'> & Co`),
      "&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp; Co",
    );
  });

  it("builds an HTML and text email with the reset link and expiry", () => {
    const { subject, html, text } = buildPasswordResetEmail({
      name: "Aysha <b>Akter</b>",
      url: resetUrl,
    });

    assert.equal(subject, "Reset your PixelMart password");
    assert.ok(html.includes("Aysha &lt;b&gt;Akter&lt;/b&gt;"));
    assert.ok(!html.includes("Aysha <b>"));
    assert.ok(html.includes(`href="${resetUrl.replace(/&/g, "&amp;")}"`));
    assert.ok(html.includes(`${PASSWORD_RESET_TTL_MINUTES} minutes`));
    assert.ok(text.includes(resetUrl));
    assert.ok(text.includes("Aysha <b>Akter</b>"));
    assert.ok(text.includes(`${PASSWORD_RESET_TTL_MINUTES} minutes`));
  });

  it("falls back to a neutral greeting when no name is available", () => {
    const { html, text } = buildPasswordResetEmail({ name: "  ", url: resetUrl });
    assert.ok(html.includes("Hi there,"));
    assert.ok(text.startsWith("Hi there,"));
  });

  it("defaults to a 60-minute token lifetime", () => {
    assert.equal(PASSWORD_RESET_TTL_MINUTES, 60);
  });
});
