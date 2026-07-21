// worker.js — JMB 2nd Test Schedule Portal
//
// Routes:
//   GET /           -> schedule portal HTML
//   GET /api/health -> JSON health check
//   *               -> 404
//
// portal.html is bundled at build time via wrangler [[rules]] Text import.

import PORTAL_HTML from "./portal.html";

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({
        status: "ok",
        service: "jmb-second-half-portal",
        client: "JMB",
        trucks: 25,
        schedule: "2026-07..2026-12",
      });
    }

    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(PORTAL_HTML, {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "public, max-age=300",
        },
      });
    }

    return new Response("Not found", { status: 404 });
  },
};
