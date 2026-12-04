export default {
  fetch() {
    return new Response("Hello, world! mudae-watcher worker is running.", {
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },
} satisfies ExportedHandler<Env>;
