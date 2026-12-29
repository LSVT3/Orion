"""Camera via ASCOM (Windows). Todas as chamadas COM ficam numa thread so."""
import array, sys, time
from concurrent.futures import ThreadPoolExecutor


def _iniciar():
    try:
        import pythoncom
        pythoncom.CoInitialize()
    except ImportError:
        pass


_fila = ThreadPoolExecutor(max_workers=1, initializer=_iniciar)
_cam = None
cancelar = False


def _conectar():
    global _cam
    try:
        import win32com.client
    except ImportError:
        raise RuntimeError("Falta o pywin32: rode o Instalar-camera.bat")
    try:
        escolha = win32com.client.Dispatch("ASCOM.Utilities.Chooser")
    except Exception:
        raise RuntimeError("Instale a plataforma ASCOM e o driver ASCOM da camera")
    escolha.DeviceType = "Camera"
    ident = escolha.Choose("")
    if not ident:
        raise RuntimeError("Nenhuma camera escolhida")
    cam = win32com.client.Dispatch(ident)
    cam.Connected = True
    _cam = cam
    return str(cam.Name)


def cartao(chave, valor):
    return f"{chave:<8}= {valor:>20}".ljust(80)


def fits(imagem, extra):
    """imagem vem do ASCOM como imagem[x][y] (ou imagem[x][y][cor])."""
    largura, altura = len(imagem), len(imagem[0])
    colorida = isinstance(imagem[0][0], (tuple, list))
    pixels = array.array("i")
    for linha in zip(*imagem):
        pixels.extend(int(p[1]) if colorida else int(p) for p in linha)
    if sys.byteorder == "little":
        pixels.byteswap()
    cab = [cartao("SIMPLE", "T"), cartao("BITPIX", 32), cartao("NAXIS", 2),
           cartao("NAXIS1", largura), cartao("NAXIS2", altura)]
    cab += [cartao(k, v) for k, v in extra.items()] + ["END".ljust(80)]
    cabecalho = "".join(cab).encode("ascii")
    dados = pixels.tobytes()
    return cabecalho + b" " * (-len(cabecalho) % 2880) + dados + bytes(-len(dados) % 2880)


def _fotografar(segundos, focal):
    global cancelar
    if not _cam:
        raise RuntimeError("Conecte a camera primeiro")
    cancelar = False
    bin_ = 2
    try:
        _cam.BinX = _cam.BinY = bin_
    except Exception:
        bin_ = 1
    _cam.StartX = _cam.StartY = 0
    _cam.NumX, _cam.NumY = _cam.CameraXSize // bin_, _cam.CameraYSize // bin_
    _cam.StartExposure(segundos, True)
    limite = time.time() + segundos + 60
    while not _cam.ImageReady:
        if cancelar or time.time() > limite:
            try:
                _cam.AbortExposure()
            except Exception:
                pass
            raise RuntimeError("Foto cancelada" if cancelar else "A camera nao entregou a foto")
        time.sleep(0.2)
    extra = {}
    if focal:
        try:
            extra = {"FOCALLEN": float(focal), "XPIXSZ": float(_cam.PixelSizeX) * bin_,
                     "YPIXSZ": float(_cam.PixelSizeY) * bin_}
        except Exception:
            pass
    return fits(_cam.ImageArray, extra)


def conectar():
    return _fila.submit(_conectar).result()


def fotografar(segundos, focal):
    return _fila.submit(_fotografar, segundos, focal).result()
