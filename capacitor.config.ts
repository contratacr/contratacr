import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.contratacr.app",
  appName: "ContrataCR",
  webDir: "mobile-web",
  server: {
    url: "https://contratacr.com",
    // Sin red o con el servidor sin responder, el WebView muestra esta pantalla de la casa («Tenemos un problema
    // temporal» + Reintentar) en vez de la página de error del sistema. Solo en la próxima versión de tienda.
    errorPath: "error.html",
    allowNavigation: [
      // localhost/127.0.0.1: al apuntar la app al servidor local, Capacitor solo
      // considera "de la app" las URLs que empiezan por server.url; sin estos
      // hosts cualquier otra ruta se abría en Safari en vez de la app.
      "localhost",
      "127.0.0.1",
      "contratacr.com",
      "*.contratacr.com",
      "*.supabase.co",
      "res.cloudinary.com",
      "www.google.com",
      "maps.googleapis.com",
    ],
  },
  android: {
    // Ver la nota de iOS: es el color que asoma bajo el WebView con el teclado.
    backgroundColor: "#FFFFFF",
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: "never",
    // Sin esto el WebView arranca en negro y se ve un cuadro oscuro antes del
    // splash: el parpadeo al abrir la app por primera vez. BLANCO, no el gris
    // de la marca: al abrirse el teclado el WebView se encoge y la franja que
    // queda entre su borde y el teclado la pinta ESTE color, no el CSS. Con
    // #F4F7FA se veía una banda gris bajo el campo de escribir, del mismo tono
    // que el teclado, como si el compositor terminara antes de tiempo.
    backgroundColor: "#FFFFFF",
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      launchFadeOutDuration: 0,
      backgroundColor: "#F4F7FA",
      showSpinner: false,
    },
    PushNotifications: {
      // Show incoming pushes while the app is open. `banner` and `list`
      // replace the deprecated iOS `alert` option and map to alert behavior
      // on Android.
      presentationOptions: ["badge", "sound", "banner", "list"],
    },
    StatusBar: {
      overlaysWebView: false,
      backgroundColor: "#FFFFFF",
      style: "LIGHT",
    },
  },
};

export default config;
