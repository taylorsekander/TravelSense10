/**
 * netlify/functions/chat.js
 *
 * Server-side proxy for the Anthropic Messages API.
 *
 * The API key is read from the ANTHROPIC_API_KEY environment variable and is
 * never sent to the browser. The front end posts to /.netlify/functions/chat
 * and this function forwards the request upstream.
 *
 * Set the key once in Netlify:
 *   Site configuration > Environment variables > Add a variable
 *     Key:   ANTHROPIC_API_KEY
 *     Value: your key
 *   Then redeploy — Netlify does not apply new variables to an existing deploy.
 *
 * Locally:
 *   ANTHROPIC_API_KEY=sk-ant-... netlify dev
 */

const UPSTREAM = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";

// A 529 (overloaded) or a 5xx is usually transient, so we retry once.
const RETRY_ONCE_ON = new Set([429, 500, 502, 503, 504, 529]);
const RETRY_DELAY_MS = 1200;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const JSON_HEADERS = {
  "content-type": "application/json",
  "cache-control": "no-store",
};

function reply(statusCode, payload) {
  return { statusCode, headers: JSON_HEADERS, body: JSON.stringify(payload) };
}

function errorReply(statusCode, message) {
  return reply(statusCode, { error: { message } });
}

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "content-type",
        "access-control-allow-methods": "POST, OPTIONS",
      },
      body: "",
    };
  }

  if (event.httpMethod !== "POST") {
    return errorReply(405, "This endpoint only accepts POST requests.");
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return errorReply(
      500,
      "ANTHROPIC_API_KEY is not configured on the server. Add it in Netlify under Site configuration > Environment variables, then redeploy."
    );
  }

  // Validate the payload so a malformed request fails clearly instead of upstream.
  let payload;
  try {
    payload = JSON.parse(event.body || "{}");
  } catch (err) {
    return errorReply(400, "Request body was not valid JSON.");
  }
  if (!Array.isArray(payload.messages) || payload.messages.length === 0) {
    return errorReply(400, "Request must include a non-empty messages array.");
  }

  const body = JSON.stringify({
    model: payload.model,
    max_tokens: payload.max_tokens || 2000,
    system: payload.system,
    messages: payload.messages,
  });

  for (let attempt = 1; attempt <= 2; attempt++) {
    let res;
    try {
      res = await fetch(UPSTREAM, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
        },
        body,
      });
    } catch (err) {
      if (attempt === 1) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      return errorReply(502, "Could not reach Claude. Please try again in a moment.");
    }

    const text = await res.text();

    if (res.ok) {
      return { statusCode: 200, headers: JSON_HEADERS, body: text };
    }

    // Retry a transient failure exactly once.
    if (RETRY_ONCE_ON.has(res.status) && attempt === 1) {
      await sleep(RETRY_DELAY_MS);
      continue;
    }

    // Translate upstream failures into something the UI can show a human.
    let upstreamMessage = "";
    try {
      const parsed = JSON.parse(text);
      upstreamMessage = (parsed && parsed.error && parsed.error.message) || "";
    } catch (err) {
      /* upstream returned non-JSON */
    }

    if (res.status === 401 || res.status === 403) {
      // Never echo the upstream auth detail; it can leak key metadata.
      return errorReply(res.status, "The server's API key was rejected. Check ANTHROPIC_API_KEY in Netlify.");
    }
    if (res.status === 429) {
      return errorReply(429, "Rate limit reached. Please wait a few seconds and try again.");
    }
    if (res.status === 529) {
      return errorReply(529, "Claude is temporarily overloaded. Please try again shortly.");
    }
    if (res.status === 400) {
      return errorReply(400, upstreamMessage || "Claude rejected that request.");
    }
    if (res.status >= 500) {
      return errorReply(502, "Claude had a server error. Please try again in a moment.");
    }

    return errorReply(res.status, upstreamMessage || `Request failed with status ${res.status}.`);
  }

  return errorReply(502, "Request failed after retrying. Please try again.");
};
