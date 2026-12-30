package br.onstep.orion;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Conexão TCP com a placa OnStepX (comandos LX200). Faz o mesmo que src/servidor/wifi.ts no programa do PC:
 * um comando por vez; "parar" não espera a fila.
 * O socket é ligado direto à rede Wi-Fi, para o Android não trocar para o 4G porque a rede da placa não tem internet.
 */
@CapacitorPlugin(name = "Lx200")
public class Lx200Plugin extends Plugin {
    private static final int TEMPO_CONEXAO_MS = 3000;
    private static final int TEMPO_RESPOSTA_MS = 1500;

    private final ExecutorService fila = Executors.newSingleThreadExecutor();     /* comandos, em ordem */
    private final ExecutorService urgente = Executors.newSingleThreadExecutor();  /* parar: nunca espera a fila */
    private final Object escrita = new Object();

    private volatile Socket sock;
    private volatile String host;
    private volatile int porta;

    @PluginMethod
    public void conectar(final PluginCall call) {
        final String h = call.getString("host", "").trim();
        final Integer p = call.getInt("porta", 0);
        if (h.isEmpty() || p == null || p < 1 || p > 65535) { call.reject("IP ou porta inválidos"); return; }
        fila.execute(() -> {
            try {
                host = h; porta = p;
                abrir();
                call.resolve();
            } catch (Exception e) {
                host = null; fechar();
                call.reject("Não conectou (" + e.getMessage() + ")");
            }
        });
    }

    @PluginMethod
    public void enviar(final PluginCall call) {
        final String c = call.getString("c", "");
        final String t = call.getString("t", "#");
        if (host == null) { call.reject("Wi-Fi não conectado"); return; }
        fila.execute(() -> {
            try {
                if (sock == null || sock.isClosed()) abrir();
                final Socket s = sock;
                final InputStream in = s.getInputStream();
                while (in.available() > 0) in.read(); /* descarta respostas antigas */
                escrever(s, c);
                String r = "";
                if (!t.isEmpty()) r = ler(s, t);
                JSObject o = new JSObject();
                o.put("r", r);
                call.resolve(o);
            } catch (Exception e) {
                fechar();
                call.reject("Falha no Wi-Fi (" + e.getMessage() + ")");
            }
        });
    }

    /** Manda parar movimento e foco na hora, sem esperar os comandos que estão na fila. */
    @PluginMethod
    public void parar(final PluginCall call) {
        if (host == null) { call.reject("Wi-Fi não conectado"); return; }
        urgente.execute(() -> {
            try {
                final Socket atual = sock;
                if (atual != null && !atual.isClosed()) {
                    try { escrever(atual, ":Q#:FQ#"); call.resolve(); return; }
                    catch (IOException e) { /* tenta uma conexão nova */ }
                }
                Socket novo = abrirSocket();
                try { escrever(novo, ":Q#:FQ#"); } finally { novo.close(); }
                call.resolve();
            } catch (Exception e) {
                call.reject("Falha ao parar (" + e.getMessage() + ")");
            }
        });
    }

    @Override
    protected void handleOnDestroy() { fechar(); }

    /* ---------- internos ---------- */

    private void abrir() throws IOException {
        fechar();
        sock = abrirSocket();
    }

    private Socket abrirSocket() throws IOException {
        Network rede = redeWifi();
        Socket s = rede != null ? rede.getSocketFactory().createSocket() : new Socket();
        try {
            s.connect(new InetSocketAddress(host, porta), TEMPO_CONEXAO_MS);
            s.setTcpNoDelay(true);
        } catch (IOException e) { s.close(); throw e; }
        return s;
    }

    private void fechar() {
        final Socket s = sock;
        sock = null;
        if (s != null) { try { s.close(); } catch (IOException e) { /* já fechado */ } }
    }

    private void escrever(Socket s, String texto) throws IOException {
        synchronized (escrita) {
            OutputStream out = s.getOutputStream();
            out.write(texto.getBytes(StandardCharsets.US_ASCII));
            out.flush();
        }
    }

    /** t: "1" um caractere, "#" texto até o # (sem o #). */
    private String ler(Socket s, String t) throws IOException {
        final InputStream in = s.getInputStream();
        final long fim = System.currentTimeMillis() + TEMPO_RESPOSTA_MS;
        final StringBuilder b = new StringBuilder();
        while (true) {
            long resta = fim - System.currentTimeMillis();
            if (resta <= 0) throw new IOException("sem resposta");
            s.setSoTimeout((int) resta);
            int x;
            try { x = in.read(); } catch (java.net.SocketTimeoutException e) { throw new IOException("sem resposta"); }
            if (x < 0) throw new IOException("conexão fechada");
            char ch = (char) x;
            if (t.equals("1")) return String.valueOf(ch);
            if (ch == '#') return b.toString();
            b.append(ch);
        }
    }

    /** A rede Wi-Fi do celular (a da placa). Se o Android ainda não a entregou, pede e espera um pouco. */
    private Network redeWifi() {
        final ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return null;
        for (Network n : cm.getAllNetworks()) {
            NetworkCapabilities c = cm.getNetworkCapabilities(n);
            if (c != null && c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return n;
        }
        final Network[] achada = new Network[1];
        final CountDownLatch pronto = new CountDownLatch(1);
        final ConnectivityManager.NetworkCallback cb = new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(Network n) { achada[0] = n; pronto.countDown(); }
        };
        try {
            cm.requestNetwork(new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build(), cb);
            pronto.await(4, TimeUnit.SECONDS);
        } catch (Exception e) { /* segue sem rede específica */ }
        finally { try { cm.unregisterNetworkCallback(cb); } catch (Exception e) { /* ignora */ } }
        return achada[0];
    }
}
