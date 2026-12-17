import type { APIRoute } from "astro";
import {
  AUTOSEND_API_KEY,
  AUTOSEND_FROM_EMAIL,
  CONTACT_EMAIL,
  TURNSTILE_SECRET_KEY,
} from "astro:env/server";

// This endpoint must be server-rendered to handle POST requests
export const prerender = false;

// Turnstile verification response type
interface TurnstileVerifyResponse {
  success: boolean;
  "error-codes"?: string[];
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const data = await request.json();
    const { name, email, message, website, turnstileToken } = data;

    // Honeypot check - if filled, it's likely a bot
    if (website) {
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    // Validate required fields
    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof message !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !message.trim()
    ) {
      return new Response(
        JSON.stringify({ error: "Missing required fields" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    // Secrets come from the Worker environment at request time (astro:env)
    const apiKey = AUTOSEND_API_KEY;
    const recipientEmail = CONTACT_EMAIL || "santosh.yadav198613@gmail.com";
    const senderEmail = AUTOSEND_FROM_EMAIL;
    const turnstileSecret = TURNSTILE_SECRET_KEY;

    // Fail closed: never deliver mail without captcha verification in
    // production. Local dev may run without a Turnstile secret.
    if (!turnstileSecret && !import.meta.env.DEV) {
      console.error(
        "Missing TURNSTILE_SECRET_KEY: refusing to send without captcha verification",
      );
      return new Response(
        JSON.stringify({ error: "Server configuration error" }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Verify Turnstile captcha token
    if (turnstileSecret && turnstileToken) {
      const turnstileResponse = await fetch(
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            secret: turnstileSecret,
            response: turnstileToken,
          }),
        },
      );

      const turnstileResult =
        (await turnstileResponse.json()) as TurnstileVerifyResponse;

      if (!turnstileResult.success) {
        console.error("Turnstile verification failed:", turnstileResult);
        return new Response(
          JSON.stringify({ error: "Captcha verification failed" }),
          {
            status: 400,
            headers: { "Content-Type": "application/json" },
          },
        );
      }
    } else if (turnstileSecret && !turnstileToken) {
      // Secret is configured but no token provided
      return new Response(JSON.stringify({ error: "Captcha token required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (!apiKey || !senderEmail) {
      console.error(
        "Missing environment variables: AUTOSEND_API_KEY and AUTOSEND_FROM_EMAIL are required",
      );
      return new Response(
        JSON.stringify({ error: "Server configuration error" }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" },
        },
      );
    }

    // Send email via Autosend API
    // Docs: https://docs.autosend.com/quickstart/email-using-api
    const response = await fetch("https://api.autosend.com/v1/mails/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        to: {
          email: recipientEmail,
          name: "Santosh Yadav",
        },
        from: {
          email: senderEmail,
          name: "Contact Form",
        },
        subject: `Contact Form: Message from ${trimmedName}`,
        text: `Name: ${trimmedName}\nEmail: ${trimmedEmail}\n\n${trimmedMessage}`,
        replyTo: trimmedEmail,
      }),
    });

    if (response.ok) {
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } else {
      const errorData = await response.text();
      console.error("Autosend API error:", errorData);
      return new Response(JSON.stringify({ error: "Failed to send email" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  } catch (error) {
    console.error("Contact form error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
};
