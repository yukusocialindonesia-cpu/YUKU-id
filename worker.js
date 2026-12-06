export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Use the custom domain as the only public canonical address.
    if (url.hostname === "yuku-friends.yukusocial-indonesia.workers.dev") {
      url.hostname = "yukupriends.my.id";
      return Response.redirect(url.toString(), 301);
    }

    return env.ASSETS.fetch(request);
  },
};
