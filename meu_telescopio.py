"""Meu Telescopio: abre a tela no navegador, fala com a placa por Wi-Fi e chama o ASTAP."""
import json, os, shutil, socket, subprocess, tempfile, threading, time, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

import camera

PORTA = 8765
AQUI = os.path.dirname(os.path.abspath(__file__))
sock = None
endereco = None
trava = threading.Lock()


def abrir():
    global sock
    fechar()
    sock = socket.create_connection(endereco, timeout=3)


def fechar():
    global sock
    if sock:
        sock.close()
    sock = None


def enviar(cmd, tipo):
    """tipo: '' sem resposta, '1' um caractere, '#' texto ate #"""
    with trava:
        if not endereco:
            raise RuntimeError("Wi-Fi nao conectado")
        try:
            if not sock:
                abrir()
            sock.setblocking(False)
            try:
                while True:  # descarta respostas antigas; vazio = conexao fechada
                    if not sock.recv(1024):
                        abrir()
                        break
            except BlockingIOError:
                pass
            sock.settimeout(1.2)
            sock.sendall(cmd.encode("ascii"))
            if not tipo:
                return ""
            resposta, fim = "", time.time() + 1.5
            while time.time() < fim:
                dados = sock.recv(128)
                if not dados:
                    raise OSError("conexao fechada")
                resposta += dados.decode("ascii", "replace")
                if tipo == "1":
                    return resposta[0]
                if "#" in resposta:
                    return resposta.split("#")[0]
            raise OSError("sem resposta")
        except OSError as e:
            fechar()
            raise RuntimeError(f"Falha no Wi-Fi ({e})")


def parar():
    """Nao espera a fila: manda parar imediatamente."""
    if not endereco:
        raise RuntimeError("Wi-Fi nao conectado")
    try:
        sock.sendall(b":Q#:FQ#")
    except (OSError, AttributeError):
        with socket.create_connection(endereco, timeout=3) as s:
            s.sendall(b":Q#:FQ#")


def achar_astap():
    for pasta in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)"), r"C:\Program Files"):
        for nome in ("astap_cli.exe", "astap.exe"):
            if pasta and os.path.isfile(os.path.join(pasta, "astap", nome)):
                return os.path.join(pasta, "astap", nome)
    return shutil.which("astap_cli") or shutil.which("astap")


def resolver(dados, ext):
    astap = achar_astap()
    if not astap:
        raise RuntimeError("ASTAP nao encontrado em C:\\Program Files\\astap")
    if ext not in (".fits", ".fit", ".tif", ".tiff", ".png", ".jpg", ".jpeg"):
        raise RuntimeError("Use uma foto FITS, TIFF, PNG ou JPG")
    with tempfile.TemporaryDirectory() as d:
        foto, saida = os.path.join(d, "foto" + ext), os.path.join(d, "resultado")
        with open(foto, "wb") as f:
            f.write(dados)
        subprocess.run([astap, "-f", foto, "-r", "180", "-o", saida], timeout=180, capture_output=True)
        r = {}
        if os.path.isfile(saida + ".ini"):
            with open(saida + ".ini", encoding="utf-8", errors="replace") as f:
                r = dict(l.strip().split("=", 1) for l in f if "=" in l)
    if r.get("PLTSOLVD", "").strip() != "T":
        raise RuntimeError("O ASTAP nao resolveu a foto. " + r.get("ERROR", r.get("WARNING", "")))
    return {"ra": float(r["CRVAL1"]) / 15, "dec": float(r["CRVAL2"])}  # horas, graus (J2000)


class Pedidos(BaseHTTPRequestHandler):
    def responder(self, codigo, corpo, tipo="application/json"):
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)

    def local(self):  # so aceita a propria tela, neste computador
        return self.headers.get("Host") in (f"127.0.0.1:{PORTA}", f"localhost:{PORTA}")

    def do_GET(self):
        if not self.local() or self.path != "/":
            return self.responder(404, b"", "text/plain")
        with open(os.path.join(AQUI, "tela.html"), "rb") as f:
            self.responder(200, f.read(), "text/html; charset=utf-8")

    def do_POST(self):
        global endereco
        # o cabecalho X-Tela impede que outros sites comandem o telescopio
        if not self.local() or self.headers.get("X-Tela") != "1":
            return self.responder(403, b"", "text/plain")
        url = urlparse(self.path)
        try:
            corpo = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            if url.path == "/camera/conectar":
                r = {"nome": camera.conectar()}
            elif url.path == "/camera/foto":
                j = json.loads(corpo)
                seg = float(j["segundos"])
                if not 0 < seg <= 60:
                    raise RuntimeError("Exposicao deve ser de ate 60 s")
                r = resolver(camera.fotografar(seg, j.get("focal")), ".fits")
            elif url.path == "/solve":
                r = resolver(corpo, parse_qs(url.query).get("ext", [""])[0].lower())
            else:
                j = json.loads(corpo or b"{}")
                r = {}
                if url.path == "/wifi":
                    with trava:
                        endereco = (j["ip"].strip(), int(j["porta"]))
                        try:
                            abrir()
                        except OSError as e:
                            endereco = None
                            raise RuntimeError(f"Nao conectou ({e})")
                elif url.path == "/cmd":
                    r = {"r": enviar(j["c"], j["t"])}
                elif url.path == "/parar":
                    camera.cancelar = True
                    if endereco:
                        parar()
            self.responder(200, json.dumps(r).encode())
        except Exception as e:
            self.responder(500, json.dumps({"erro": str(e)}).encode())

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    servidor = ThreadingHTTPServer(("127.0.0.1", PORTA), Pedidos)
    print(f"Meu Telescopio em http://127.0.0.1:{PORTA}  (feche esta janela para sair)")
    threading.Timer(0.5, webbrowser.open, [f"http://127.0.0.1:{PORTA}"]).start()
    servidor.serve_forever()
