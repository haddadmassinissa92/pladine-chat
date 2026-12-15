// public/sw.js

// Les notifications push sont affichées par le service worker lorsque
// l'application est en arrière-plan ou fermée. Si un onglet est déjà visible
// et actif, l'interface reçoit le message par Socket.IO : on évite alors
// d'afficher une seconde notification système.
self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    let data = {};
    try {
      data = event.data ? event.data.json() : {};
    } catch {
      data = { body: event.data ? event.data.text() : "" };
    }

    const windows = await clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    const hasVisibleFocusedClient = windows.some(
      (client) => client.visibilityState === "visible" && client.focused,
    );
    if (hasVisibleFocusedClient) return;

    const title = data.title || "PladiChat";
    const options = {
      body: data.body || "",
      icon: data.icon || "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/" },
    };

    await self.registration.showNotification(title, options);
  })());
});

// Au clic sur la notification : ramène au premier plan un onglet PladiChat
// déjà ouvert s'il y en a un, sinon en ouvre un nouveau.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || "/";

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (new URL(client.url).origin === self.location.origin && "focus" in client) {
            if ("navigate" in client) client.navigate(targetUrl);
            return client.focus();
          }
        }
        if (clients.openWindow) return clients.openWindow(targetUrl);
      }),
  );
});
