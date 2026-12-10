// Lee la tasa oficial del dólar publicada en https://www.bcv.org.ve/
// La lista de precios la consulta en /.netlify/functions/tasa-bcv
import https from "node:https";

const URL_BCV = "https://www.bcv.org.ve/";

function descargar(url, sinVerificarCertificado) {
  return new Promise((resolver, rechazar) => {
    const req = https.get(url, {
      // El sitio del BCV a veces no envía completa su cadena de certificados;
      // solo en ese caso se reintenta sin verificarla (es una página pública de solo lectura).
      rejectUnauthorized: !sinVerificarCertificado,
      headers: { "User-Agent": "Mozilla/5.0 (CentroFotocopiadoSS lista de precios)" },
      timeout: 12000,
    }, res => {
      if (res.statusCode !== 200) { res.resume(); return rechazar(new Error("HTTP " + res.statusCode)); }
      let datos = "";
      res.setEncoding("utf8");
      res.on("data", c => datos += c);
      res.on("end", () => resolver(datos));
    });
    req.on("timeout", () => req.destroy(new Error("Tiempo agotado")));
    req.on("error", rechazar);
  });
}

const json = (obj, status = 200, cache = "public, max-age=0, s-maxage=900") =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache },
  });

export default async (req) => {
  const depurar = new URL(req.url).searchParams.has("debug");
  try {
    let html;
    try { html = await descargar(URL_BCV, false); }
    catch (e) { html = await descargar(URL_BCV, true); }

    const bloque = html.match(/id="dolar"[\s\S]*?<strong[^>]*>([\s\S]*?)<\/strong>/);
    const m = bloque && bloque[1].replace(/<[^>]*>/g, "").match(/\d[\d.]*,\d+/);
    if (!m || depurar) {
      const i = html.indexOf("dolar");
      if (depurar) return json({ largo: html.length, inicio: html.slice(0, 300), cerca: i >= 0 ? html.slice(i + 300, i + 900) : null, bloque: bloque && bloque[1], tasa: m && m[0] }, 200, "no-store");
      return json({ error: "No se encontró la tasa en bcv.org.ve" }, 502, "no-store");
    }

    const tasa = parseFloat(m[0].replace(/\./g, "").replace(",", "."));
    if (!(tasa > 0)) return json({ error: "Tasa inválida" }, 502, "no-store");

    const f = html.match(/Fecha Valor:[\s\S]*?content="([^"]+)"/);
    return json({ tasa, fechaValor: f ? f[1] : null, fuente: "bcv.org.ve" });
  } catch (e) {
    return json({ error: "No se pudo consultar el BCV: " + e.message }, 502, "no-store");
  }
};
