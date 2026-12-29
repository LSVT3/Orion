/* Clima do local de observação (Open-Meteo, gratuito e sem cadastro). Guarda a última resposta em disco para mostrar sem internet. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const URL_BASE = process.env.CLIMA_URL || "https://api.open-meteo.com/v1/forecast";
const CACHE = process.env.TELESCOPIO_CLIMA_CACHE || path.join(process.env.LOCALAPPDATA || tmpdir(), "OnStepBR", "clima.json");

type Guardado = { atualizado: number; lat: string; lon: string; dados: unknown };

async function lerCache(lat: string, lon: string): Promise<Guardado | null> {
  try {
    const g = JSON.parse(await readFile(CACHE, "utf8")) as Guardado;
    return g.lat === lat && g.lon === lon ? g : null; /* dados de outro local não servem */
  } catch { return null; }
}

export async function buscar(latitude: number, longitude: number) {
  if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180)) throw new Error("Local invalido");
  /* nos testes (modo sem navegador) a internet fica desligada, a menos que o teste aponte para um servidor falso */
  if (process.env.TELESCOPIO_SEM_NAVEGADOR && !process.env.CLIMA_URL) return { indisponivel: true as const, erro: "Clima desligado no modo de teste" };
  const lat = latitude.toFixed(2), lon = longitude.toFixed(2); /* arredondado (~1 km): o local exato não sai do computador */
  const consulta = `?latitude=${lat}&longitude=${lon}&timezone=auto&wind_speed_unit=kmh&forecast_days=2` +
    "&current=temperature_2m,relative_humidity_2m,dew_point_2m,cloud_cover,pressure_msl,wind_speed_10m,wind_gusts_10m,is_day" +
    "&hourly=temperature_2m,dew_point_2m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,precipitation_probability";
  try {
    const r = await fetch(URL_BASE + consulta, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error("O servico de clima respondeu " + r.status);
    const dados = (await r.json()) as any;
    if (!dados?.current || !dados?.hourly) throw new Error("Resposta de clima inesperada");
    const g: Guardado = { atualizado: Date.now(), lat, lon, dados };
    try { await mkdir(path.dirname(CACHE), { recursive: true }); await writeFile(CACHE, JSON.stringify(g)); } catch { /* sem cache não atrapalha */ }
    return { ...g, offline: false };
  } catch (e: any) {
    const g = await lerCache(lat, lon);
    if (g) return { ...g, offline: true, erro: String(e?.message ?? e) };
    return { indisponivel: true as const, erro: "Sem internet e ainda nao ha clima guardado para este local" }; /* situação normal, não é erro de HTTP */
  }
}
