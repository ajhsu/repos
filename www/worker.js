// Sends www.repos-app.com to repos-app.com, with the same path and query.
export default {
  fetch(request) {
    const url = new URL(request.url);
    url.hostname = "repos-app.com";
    url.protocol = "https:";
    return Response.redirect(url.toString(), 301);
  },
};
