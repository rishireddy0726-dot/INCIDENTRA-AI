package com.aegis.aegis_backend.monitoring;

import java.net.URI;
import java.net.Socket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.security.cert.X509Certificate;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.*;
import javax.net.ssl.*;

import org.springframework.stereotype.Service;

@Service
public class WebsiteProbeService {

    private final WebsiteUrlValidator urls;

    private final ScheduledExecutorService deadlines =
        Executors.newSingleThreadScheduledExecutor(
            Thread.ofPlatform()
                .daemon(true)
                .name("monitor-deadline")
                .factory());
    private final PublicAddressValidator addresses;

    private final ExecutorService dnsExecutor =
        new ThreadPoolExecutor(
            2, 2, 0L, TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<>(8),
            Thread.ofPlatform().daemon(true).name("monitor-dns-", 0).factory(),
            new ThreadPoolExecutor.AbortPolicy());

    public WebsiteProbeService(
        WebsiteUrlValidator urls,
        PublicAddressValidator addresses) {

        this.urls = urls;
        this.addresses = addresses;
    }

    public record ProbeResult(
        boolean reachable,
        Integer httpStatus,
        Long responseTimeMs,
        String result,
        String errorCategory,
        Instant sslExpiresAt
    ) {}

    private List<InetAddress> resolve(String hostname)
            throws Exception {

        Future<List<InetAddress>> future =
            dnsExecutor.submit(
                () -> addresses.resolvePublic(hostname));

        try {
            return future.get(5, TimeUnit.SECONDS);
        } finally {
            future.cancel(true);
        }
    }

    public ProbeResult probe(String websiteUrl) {

        long start = System.nanoTime();
        Instant sslExpiry = null;

        try {
            var validated = urls.validate(websiteUrl);

            URI uri = URI.create(URI.create(validated.url()).toASCIIString());

            String hostname = validated.hostname();

            boolean secure =
                "https".equalsIgnoreCase(uri.getScheme());

            int port = secure ? 443 : 80;

            List<InetAddress> resolved = resolve(hostname);

            InetAddress target = resolved.getFirst();

            if (!addresses.isPublic(target)) {
                return failure("UNSAFE_ADDRESS");
            }

            // Connect directly to the validated address.
            // No second DNS lookup is performed.
            try (Socket raw = new Socket(java.net.Proxy.NO_PROXY)) {

                ScheduledFuture<?> deadline =
                    deadlines.schedule(() -> {
                        try {
                            raw.close();
                        } catch (Exception ignored) {
                        }
                    }, 12, TimeUnit.SECONDS);

                try {

                raw.connect(
                    new InetSocketAddress(target, port),
                    4000);

                raw.setSoTimeout(4000);

                Socket connection = raw;

                if (secure) {

                    SSLSocketFactory factory =
                        (SSLSocketFactory)
                            SSLSocketFactory.getDefault();

                    SSLSocket tls = (SSLSocket)
                        factory.createSocket(
                            raw, hostname, port, true);

                    SSLParameters parameters =
                        tls.getSSLParameters();

                    parameters.setEndpointIdentificationAlgorithm(
                        "HTTPS");

                    parameters.setServerNames(
                        List.of(new SNIHostName(hostname)));

                    tls.setSSLParameters(parameters);
                    tls.setSoTimeout(4000);
                    tls.startHandshake();

                    var certificates =
                        tls.getSession().getPeerCertificates();

                    if (certificates.length > 0 &&
                        certificates[0] instanceof X509Certificate cert) {

                        sslExpiry = cert.getNotAfter().toInstant();
                    }

                    connection = tls;
                }

                try (Socket active = connection) {

                    String path = uri.getRawPath();

                    if (path == null || path.isEmpty()) {
                        path = "/";
                    }

                    String request =
                        "GET " + path + " HTTP/1.1\r\n" +
                        "Host: " + hostname + "\r\n" +
                        "User-Agent: INCIDENTRA-AI-Monitor/5.0\r\n" +
                        "Accept: */*\r\n" +
                        "Connection: close\r\n\r\n";

                    active.getOutputStream().write(
                        request.getBytes(StandardCharsets.US_ASCII));

                    active.getOutputStream().flush();

                    String line = readStatusLine(active);

                    if (!line.matches(
                        "HTTP/1\\.[01] [1-5][0-9]{2}( .*)?")) {

                        return failure("INVALID_HTTP_RESPONSE");
                    }

                    int status =
                        Integer.parseInt(line.substring(9, 12));

                    if (status < 200) {
                        return failure("INCOMPLETE_HTTP_RESPONSE");
                    }

                    long elapsed =
                        TimeUnit.NANOSECONDS.toMillis(
                            System.nanoTime() - start);

                    String result;

                    if (status >= 200 && status < 300) {
                        result = "ONLINE";
                    } else if (status >= 500) {
                        result = "OFFLINE";
                    } else {
                        result = "DEGRADED";
                    }

                    return new ProbeResult(
                        true,
                        status,
                        elapsed,
                        result,
                        status >= 400 ? "HTTP_ERROR" : null,
                        sslExpiry
                    );
                }
                } finally {
                    deadline.cancel(false);
                }
            }

        } catch (SSLException ex) {
            return failure("TLS_ERROR");

        } catch (TimeoutException ex) {
            return failure("DNS_UNAVAILABLE");
        } catch (SocketTimeoutException ex) {
            return failure("TIMEOUT");

        } catch (ExecutionException ex) {

            if (ex.getCause() instanceof IllegalArgumentException) {
                return failure("UNSAFE_ADDRESS");
            }

            if (ex.getCause() instanceof UnknownHostException) {
                return failure("DNS_ERROR");
            }

            return failure("DNS_UNAVAILABLE");

        } catch (RejectedExecutionException ex) {
            return failure("MONITOR_BUSY");

        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return failure("INTERRUPTED");

        } catch (IllegalArgumentException ex) {
            return failure("INVALID_TARGET");

        } catch (Exception ex) {
            return failure("CONNECTION_ERROR");
        }
    }

        private String readStatusLine(Socket socket)
            throws Exception {

        var input = socket.getInputStream();
        StringBuilder line = new StringBuilder();

        long deadline =
            System.nanoTime() + TimeUnit.SECONDS.toNanos(4);

        boolean carriageReturn = false;

        while (line.length() < 1024) {

            long remaining = deadline - System.nanoTime();

            if (remaining <= 0) {
                throw new SocketTimeoutException();
            }

            socket.setSoTimeout((int) Math.max(
                1, TimeUnit.NANOSECONDS.toMillis(remaining)));

            int value = input.read();

            if (value == -1) {
                return "";
            }

            if (carriageReturn) {
                return value == '\n' ? line.toString() : "";
            }

            if (value == '\r') {
                carriageReturn = true;
                continue;
            }

            if (value < 32 || value > 126) {
                return "";
            }

            line.append((char) value);
        }

        return "";
    }
private ProbeResult failure(String category) {

        String result = switch (category) {
            case "UNSAFE_ADDRESS",
                 "INVALID_TARGET",
                 "MONITOR_BUSY",
                 "INTERRUPTED",
                 "DNS_UNAVAILABLE", "INCOMPLETE_HTTP_RESPONSE" -> "UNKNOWN";
            default -> "OFFLINE";
        };

        return new ProbeResult(
            false, null, null,
            result, category, null);
    }

    @jakarta.annotation.PreDestroy
    public void shutdown() {
        dnsExecutor.shutdownNow();
        deadlines.shutdownNow();
    }
}