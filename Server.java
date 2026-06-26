import com.sun.net.httpserver.HttpServer;
import com.sun.net.httpserver.HttpExchange;

import java.awt.Desktop;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Map;

/**
 * Sky Hopper - self-contained static server + launcher.
 *
 * Serves the game from embedded classpath resources (under /web) when packaged
 * into a jar/exe, and falls back to the local filesystem during development.
 * Automatically opens the default browser to the game.
 *
 * Dev run:   java Server.java
 * Packaged:  launched by SkyHopper.exe
 */
public class Server {

    private static final int PORT = 8000;
    private static final Path ROOT = Paths.get(".").toAbsolutePath().normalize();

    private static final Map<String, String> MIME = Map.of(
            ".html", "text/html; charset=utf-8",
            ".css",  "text/css; charset=utf-8",
            ".js",   "application/javascript; charset=utf-8",
            ".png",  "image/png",
            ".jpg",  "image/jpeg",
            ".svg",  "image/svg+xml",
            ".ico",  "image/x-icon"
    );

    public static void main(String[] args) {
        // Try the preferred port first, then fall back to the next free ports.
        // This avoids a hard crash ("Failed to launch JVM") when 8000 is busy.
        int[] candidates = { PORT, 8001, 8002, 8003, 8080, 0 }; // 0 = any free port
        HttpServer server = null;
        int boundPort = -1;

        for (int p : candidates) {
            try {
                server = HttpServer.create(new InetSocketAddress("127.0.0.1", p), 0);
                boundPort = server.getAddress().getPort();
                break;
            } catch (IOException e) {
                // port in use, try the next candidate
            }
        }

        if (server == null) {
            System.err.println("Sky Hopper: could not bind to any port. Is it already running?");
            // Keep the window readable for a moment instead of crashing the launcher.
            sleep(8000);
            return;
        }

        server.createContext("/", Server::handle);
        server.setExecutor(null);
        server.start();

        String url = "http://localhost:" + boundPort + "/";
        System.out.println("Sky Hopper running at " + url);

        openBrowser(url);

        // Keep the process alive (jpackage launcher needs the JVM to stay up).
        try {
            Thread.currentThread().join();
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
        }
    }

    private static void sleep(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException ignored) { Thread.currentThread().interrupt(); }
    }

    private static void openBrowser(String url) {
        try {
            if (Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.BROWSE)) {
                Desktop.getDesktop().browse(URI.create(url));
                return;
            }
        } catch (Exception ignored) { /* fall through */ }
        // Fallback for headless Desktop support on Windows.
        try {
            new ProcessBuilder("rundll32", "url.dll,FileProtocolHandler", url).start();
        } catch (IOException ignored) { /* user can open manually */ }
    }

    private static void handle(HttpExchange exchange) throws IOException {
        String rawPath = exchange.getRequestURI().getPath();
        if (rawPath.equals("/")) rawPath = "/index.html";

        byte[] body = loadResource(rawPath);
        if (body == null) {
            byte[] msg = "404 Not Found".getBytes();
            exchange.sendResponseHeaders(404, msg.length);
            try (OutputStream os = exchange.getResponseBody()) { os.write(msg); }
            return;
        }

        exchange.getResponseHeaders().set("Content-Type", contentType(rawPath));
        exchange.getResponseHeaders().set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        exchange.getResponseHeaders().set("Pragma", "no-cache");
        exchange.getResponseHeaders().set("Expires", "0");
        exchange.sendResponseHeaders(200, body.length);
        try (OutputStream os = exchange.getResponseBody()) { os.write(body); }
    }

    /** Load from embedded resources (/web/...) first, then from the filesystem. */
    private static byte[] loadResource(String rawPath) throws IOException {
        String rel = rawPath.startsWith("/") ? rawPath.substring(1) : rawPath;

        // 1) Embedded resource (used by the packaged exe)
        try (InputStream in = Server.class.getResourceAsStream("/web/" + rel)) {
            if (in != null) return in.readAllBytes();
        }

        // 2) Filesystem fallback (used during development), with traversal guard
        Path file = ROOT.resolve(rel).normalize();
        if (file.startsWith(ROOT) && Files.exists(file) && !Files.isDirectory(file)) {
            return Files.readAllBytes(file);
        }
        return null;
    }

    private static String contentType(String path) {
        int dot = path.lastIndexOf('.');
        String ext = dot >= 0 ? path.substring(dot).toLowerCase() : "";
        return MIME.getOrDefault(ext, "application/octet-stream");
    }
}
