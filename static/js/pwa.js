(() => {
  let installPrompt = null;
  const button = document.getElementById("install-app");
  const help = document.getElementById("install-help");
  if (!button) return;
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isStandalone = window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  if (isStandalone) {
    button.textContent = "Aplicación instalada";
    button.disabled = true;
    help.textContent = "Ya estás utilizando la aplicación instalada.";
  } else if (isIOS) {
    button.textContent = "Cómo instalar en iPhone";
    help.textContent = "En Safari: toca Compartir y luego “Añadir a pantalla de inicio”.";
  }
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    button.textContent = "Instalar aplicación";
    help.textContent = "Tu navegador permite instalarla directamente en el dispositivo.";
  });
  button.addEventListener("click", async () => {
    if (isStandalone) return;
    if (isIOS) {
      help.textContent = "Abre esta página en Safari, toca el botón Compartir y elige “Añadir a pantalla de inicio”.";
      return;
    }
    if (installPrompt) {
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      help.textContent = choice.outcome === "accepted"
        ? "Instalación aceptada. Busca el icono del Analizador Estructural en tu dispositivo."
        : "Puedes instalarla más tarde desde el menú de instalación del navegador.";
      installPrompt = null;
    } else {
      help.textContent = "Abre el menú del navegador y selecciona “Instalar aplicación” o “Añadir a pantalla de inicio”. Entra mediante la dirección HTTPS publicada.";
    }
  });
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js").catch((err) => console.warn("No se pudo registrar el modo instalable:", err));
    });
  }
})();
